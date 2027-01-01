using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("OVERDRIVE Ground Run (Beta)")]
[assembly: AssemblyDescription("OVERDRIVE Ground Run Beta - made by tomiwebpro")]
[assembly: AssemblyCompany("tomiwebpro")]
[assembly: AssemblyProduct("OVERDRIVE Ground Run Beta")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace OverdriveGroundBeta
{
    static class Program
    {
        private const int PreferredPort = 47823;
        private static readonly object StopLock = new object();
        private static volatile bool _running = true;
        private static TcpListener _listener;
        private static string _wwwRoot;

        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".htm", "text/html; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".js", "application/javascript; charset=utf-8" },
            { ".mjs", "application/javascript; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".woff2", "font/woff2" },
            { ".woff", "font/woff" },
            { ".svg", "image/svg+xml" },
            { ".png", "image/png" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".ico", "image/x-icon" },
            { ".txt", "text/plain; charset=utf-8" },
            { ".md", "text/markdown; charset=utf-8" },
            { ".wasm", "application/wasm" }
        };

        [STAThread]
        static void Main()
        {
            try
            {
                string appDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "OverdriveGroundBeta");
                _wwwRoot = Path.Combine(appDir, "www");
                string profileDir = Path.Combine(appDir, "profile");
                Directory.CreateDirectory(appDir);
                Directory.CreateDirectory(profileDir);

                ExtractBundledSite(_wwwRoot);

                int port = StartServer();
                string url = "http://127.0.0.1:" + port + "/index.html";

                Process browserProc = LaunchAppWindow(url, profileDir);
                if (browserProc != null)
                {
                    browserProc.WaitForExit();
                }
                else
                {
                    Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                    MessageBox.Show(
                        "OVERDRIVE Ground Run (Beta) is running at:\n" + url + "\n\nClick OK to stop the local game server.",
                        "OVERDRIVE Ground Run (Beta)",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to start OVERDRIVE Ground Run (Beta):\n\n" + ex.Message,
                    "OVERDRIVE Ground Run (Beta)",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
            finally
            {
                StopServer();
            }
        }

        private static void ExtractBundledSite(string targetDir)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("www.zip"))
            {
                if (stream == null)
                    throw new InvalidOperationException("Embedded game package (www.zip) was not found.");

                using (MemoryStream buffer = new MemoryStream())
                {
                    stream.CopyTo(buffer);
                    byte[] data = buffer.ToArray();
                    string hash;
                    using (SHA256 sha = SHA256.Create())
                    {
                        byte[] digest = sha.ComputeHash(data);
                        StringBuilder sb = new StringBuilder(digest.Length * 2);
                        foreach (byte b in digest) sb.Append(b.ToString("x2"));
                        hash = sb.ToString();
                    }

                    string stampPath = Path.Combine(targetDir, ".bundle.sha256");
                    string indexPath = Path.Combine(targetDir, "index.html");
                    if (File.Exists(stampPath) && File.Exists(indexPath) && File.ReadAllText(stampPath).Trim() == hash)
                    {
                        return;
                    }

                    if (Directory.Exists(targetDir))
                    {
                        Directory.Delete(targetDir, true);
                    }
                    Directory.CreateDirectory(targetDir);

                    buffer.Position = 0;
                    string fullRoot = Path.GetFullPath(targetDir) + Path.DirectorySeparatorChar;
                    using (ZipArchive zip = new ZipArchive(buffer, ZipArchiveMode.Read))
                    {
                        foreach (ZipArchiveEntry entry in zip.Entries)
                        {
                            string destPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                            if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                                continue;

                            if (string.IsNullOrEmpty(entry.Name))
                            {
                                Directory.CreateDirectory(destPath);
                                continue;
                            }

                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            entry.ExtractToFile(destPath, true);
                        }
                    }

                    File.WriteAllText(stampPath, hash);
                }
            }
        }

        private static int StartServer()
        {
            try
            {
                _listener = new TcpListener(IPAddress.Loopback, PreferredPort);
                _listener.Start();
            }
            catch (SocketException)
            {
                _listener = new TcpListener(IPAddress.Loopback, 0);
                _listener.Start();
            }

            int port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            Thread acceptThread = new Thread(AcceptLoop) { IsBackground = true };
            acceptThread.Start();
            return port;
        }

        private static void StopServer()
        {
            lock (StopLock)
            {
                _running = false;
                if (_listener != null)
                {
                    try { _listener.Stop(); } catch { }
                    _listener = null;
                }
            }
        }

        private static void AcceptLoop()
        {
            while (_running)
            {
                TcpClient client = null;
                try
                {
                    TcpListener listener = _listener;
                    if (listener == null) break;
                    client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (client != null)
                    {
                        try { client.Close(); } catch { }
                    }
                    if (!_running) break;
                }
            }
        }

        private static void HandleClient(object state)
        {
            using (TcpClient client = (TcpClient)state)
            {
                try
                {
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    using (NetworkStream stream = client.GetStream())
                    using (StreamReader reader = new StreamReader(stream, Encoding.ASCII, false, 4096, true))
                    {
                        string requestLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(requestLine)) return;

                        string line;
                        while (!string.IsNullOrEmpty(line = reader.ReadLine())) { }

                        string[] parts = requestLine.Split(' ');
                        if (parts.Length < 2)
                        {
                            WriteResponse(stream, "400 Bad Request", "text/plain", new byte[0], true);
                            return;
                        }

                        string method = parts[0];
                        if (method != "GET" && method != "HEAD")
                        {
                            WriteResponse(stream, "405 Method Not Allowed", "text/plain", new byte[0], true);
                            return;
                        }

                        string rawTarget = parts[1];
                        int qIdx = rawTarget.IndexOf('?');
                        string rawPath = qIdx >= 0 ? rawTarget.Substring(0, qIdx) : rawTarget;
                        int hIdx = rawPath.IndexOf('#');
                        if (hIdx >= 0) rawPath = rawPath.Substring(0, hIdx);

                        string relPath = Uri.UnescapeDataString(rawPath).TrimStart('/');
                        if (string.IsNullOrEmpty(relPath)) relPath = "index.html";

                        string rootFull = Path.GetFullPath(_wwwRoot) + Path.DirectorySeparatorChar;
                        string candidate = Path.GetFullPath(Path.Combine(_wwwRoot, relPath.Replace('/', Path.DirectorySeparatorChar)));
                        if (!candidate.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || !File.Exists(candidate))
                        {
                            byte[] notFound = Encoding.UTF8.GetBytes("Not found");
                            WriteResponse(stream, "404 Not Found", "text/plain; charset=utf-8", notFound, method == "HEAD");
                            return;
                        }

                        string ext = Path.GetExtension(candidate);
                        string mime;
                        if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";

                        byte[] body = File.ReadAllBytes(candidate);
                        WriteResponse(stream, "200 OK", mime, body, method == "HEAD");
                    }
                }
                catch
                {
                }
            }
        }

        private static void WriteResponse(NetworkStream stream, string status, string contentType, byte[] body, bool headOnly)
        {
            string headers =
                "HTTP/1.1 " + status + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";
            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!headOnly && body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        private static string FindBrowser()
        {
            string[] candidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe")
            };
            foreach (string path in candidates)
            {
                if (File.Exists(path)) return path;
            }
            return null;
        }

        private static Process LaunchAppWindow(string url, string profileDir)
        {
            string browser = FindBrowser();
            if (browser == null) return null;

            string args =
                "--app=\"" + url + "\" " +
                "--user-data-dir=\"" + profileDir + "\" " +
                "--window-size=1280,800 " +
                "--no-first-run " +
                "--no-default-browser-check";

            ProcessStartInfo psi = new ProcessStartInfo(browser, args)
            {
                UseShellExecute = false
            };
            return Process.Start(psi);
        }
    }
}
