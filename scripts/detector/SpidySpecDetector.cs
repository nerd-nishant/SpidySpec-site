using System;
using System.Collections.Generic;
using System.IO;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace SpidySpecDetector
{
    internal sealed class HardwareSnapshot
    {
        public string CpuRaw = "";
        public List<string> GpusRaw = new List<string>();
        public int Threads = 4;
        public int RamGB = 8;
        public int FreeStorageGB = 100;
        public int TotalStorageGB = 256;
        public bool HasSSD = true;
        public string Os = "Windows 11";
    }

    internal static class Program
    {
        private const int DefaultPort = 47821;
        private const int DefaultTimeoutSeconds = 300;

        private static int Main(string[] args)
        {
            int port = DefaultPort;
            int timeoutSeconds = DefaultTimeoutSeconds;

            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--port" && i + 1 < args.Length)
                {
                    int p;
                    if (int.TryParse(args[i + 1], out p) && p > 1024 && p < 65535)
                    {
                        port = p;
                    }
                    i++;
                }
                else if (args[i] == "--timeout" && i + 1 < args.Length)
                {
                    int t;
                    if (int.TryParse(args[i + 1], out t) && t >= 1 && t <= 3600)
                    {
                        timeoutSeconds = t;
                    }
                    i++;
                }
            }

            HardwareSnapshot hw = CollectHardware();
            string json = BuildJson(hw);

            Console.Title = "SpidySpec Hardware Detector";
            Console.ForegroundColor = ConsoleColor.Cyan;
            Console.WriteLine("==================================================");
            Console.WriteLine("         SPIDYSPEC HARDWARE DETECTOR              ");
            Console.WriteLine("==================================================");
            Console.ResetColor();
            Console.WriteLine("CPU      : " + hw.CpuRaw + " (" + hw.Threads + " threads)");
            Console.WriteLine("GPU(s)   : " + (hw.GpusRaw.Count > 0 ? string.Join(", ", hw.GpusRaw.ToArray()) : "None"));
            Console.WriteLine("Memory   : " + hw.RamGB + " GB RAM");
            Console.WriteLine("Storage  : " + hw.FreeStorageGB + " GB free / " + hw.TotalStorageGB + " GB total (" + (hw.HasSSD ? "SSD/NVMe" : "HDD") + ")");
            Console.WriteLine("OS       : " + hw.Os);
            Console.WriteLine();

            TcpListener listener = new TcpListener(IPAddress.Loopback, port);
            try
            {
                listener.Start();
            }
            catch (Exception ex)
            {
                Console.ForegroundColor = ConsoleColor.Red;
                Console.WriteLine("Could not listen on 127.0.0.1:" + port + " - " + ex.Message);
                Console.WriteLine("Another SpidySpec Detector may already be running.");
                Console.ResetColor();
                Thread.Sleep(3000);
                return 1;
            }

            Console.ForegroundColor = ConsoleColor.Green;
            Console.WriteLine("Ready on http://127.0.0.1:" + port + "/hardware (auto-closes in " + timeoutSeconds + "s)");
            Console.ForegroundColor = ConsoleColor.Yellow;
            Console.WriteLine("Keep this window open and click \"Detect My PC\" in your browser.");
            Console.ResetColor();

            DateTime deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
            try
            {
                while (DateTime.UtcNow < deadline)
                {
                    if (!listener.Pending())
                    {
                        Thread.Sleep(80);
                        continue;
                    }

                    TcpClient client = listener.AcceptTcpClient();
                    HandleClient(client, json);
                }
            }
            finally
            {
                listener.Stop();
            }

            return 0;
        }

        private static HardwareSnapshot CollectHardware()
        {
            HardwareSnapshot hw = new HardwareSnapshot();
            hw.Threads = Math.Max(1, Environment.ProcessorCount);

            // 1. CPU & Logical Threads
            try
            {
                int logicalSum = 0;
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT Name, NumberOfLogicalProcessors FROM Win32_Processor"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        if (string.IsNullOrEmpty(hw.CpuRaw) && obj["Name"] != null)
                        {
                            hw.CpuRaw = CollapseWhitespace(obj["Name"].ToString());
                        }
                        if (obj["NumberOfLogicalProcessors"] != null)
                        {
                            logicalSum += Convert.ToInt32(obj["NumberOfLogicalProcessors"]);
                        }
                    }
                }
                if (logicalSum > 0)
                {
                    hw.Threads = logicalSum;
                }
            }
            catch
            {
                // Keep defaults
            }

            // 2. GPUs
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT Name FROM Win32_VideoController"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        if (obj["Name"] != null)
                        {
                            string gpuName = CollapseWhitespace(obj["Name"].ToString());
                            if (!string.IsNullOrEmpty(gpuName) && !hw.GpusRaw.Contains(gpuName))
                            {
                                hw.GpusRaw.Add(gpuName);
                            }
                        }
                    }
                }
            }
            catch
            {
                // Ignore WMI GPU errors
            }

            // 3. Physical Memory
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT TotalPhysicalMemory FROM Win32_ComputerSystem"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        if (obj["TotalPhysicalMemory"] != null)
                        {
                            double bytes = Convert.ToDouble(obj["TotalPhysicalMemory"]);
                            hw.RamGB = Math.Max(2, (int)Math.Round(bytes / (1024.0 * 1024.0 * 1024.0)));
                            break;
                        }
                    }
                }
            }
            catch
            {
                // Ignore RAM error
            }

            // 4. Fixed Drives Total & Free Storage
            try
            {
                long freeBytesTotal = 0;
                long totalBytesAll = 0;
                foreach (DriveInfo d in DriveInfo.GetDrives())
                {
                    if (d.DriveType == DriveType.Fixed && d.IsReady)
                    {
                        freeBytesTotal += d.AvailableFreeSpace;
                        totalBytesAll += d.TotalSize;
                    }
                }
                if (totalBytesAll > 0)
                {
                    hw.FreeStorageGB = Math.Max(1, (int)Math.Round(freeBytesTotal / (1024.0 * 1024.0 * 1024.0)));
                    hw.TotalStorageGB = Math.Max(1, (int)Math.Round(totalBytesAll / (1024.0 * 1024.0 * 1024.0)));
                }
            }
            catch
            {
                // Keep default
            }

            // 5. SSD/NVMe vs HDD detection
            hw.HasSSD = DetectSsdPresence();

            // 6. Windows OS Version
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT Caption, BuildNumber FROM Win32_OperatingSystem"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        string caption = obj["Caption"] != null ? obj["Caption"].ToString() : "";
                        int build = 0;
                        if (obj["BuildNumber"] != null)
                        {
                            int.TryParse(obj["BuildNumber"].ToString(), out build);
                        }
                        if (build >= 22000 || caption.IndexOf("Windows 11", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            hw.Os = "Windows 11";
                        }
                        else if (caption.IndexOf("Windows 8.1", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            hw.Os = "Windows 8.1";
                        }
                        else if (caption.IndexOf("Windows 7", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            hw.Os = "Windows 7";
                        }
                        else
                        {
                            hw.Os = "Windows 10";
                        }
                        break;
                    }
                }
            }
            catch
            {
                Version ver = Environment.OSVersion.Version;
                hw.Os = ver.Build >= 22000 ? "Windows 11" : "Windows 10";
            }

            return hw;
        }

        private static bool DetectSsdPresence()
        {
            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher(@"root\Microsoft\Windows\Storage", "SELECT MediaType FROM MSFT_PhysicalDisk"))
                {
                    foreach (ManagementObject obj in searcher.Get())
                    {
                        if (obj["MediaType"] != null && Convert.ToInt32(obj["MediaType"]) == 4)
                        {
                            return true;
                        }
                    }
                }
                return false;
            }
            catch
            {
                try
                {
                    using (ManagementObjectSearcher searcher = new ManagementObjectSearcher("SELECT Model, MediaType FROM Win32_DiskDrive"))
                    {
                        foreach (ManagementObject obj in searcher.Get())
                        {
                            string model = obj["Model"] != null ? obj["Model"].ToString() : "";
                            if (model.IndexOf("SSD", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                model.IndexOf("NVMe", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                model.IndexOf("Solid", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                return true;
                            }
                        }
                    }
                }
                catch
                {
                    // Assume SSD on modern Windows if unreadable
                }
                return true;
            }
        }

        private static void HandleClient(TcpClient client, string json)
        {
            try
            {
                client.ReceiveTimeout = 1500;
                client.SendTimeout = 1500;

                using (NetworkStream stream = client.GetStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.ASCII, false, 1024, true))
                {
                    string requestLine = reader.ReadLine();
                    if (string.IsNullOrEmpty(requestLine))
                    {
                        return;
                    }

                    string[] parts = requestLine.Split(' ');
                    string method = parts.Length >= 1 ? parts[0].ToUpperInvariant() : "";
                    string path = parts.Length >= 2 ? parts[1].Split('?')[0] : "/";

                    string origin = "";
                    while (true)
                    {
                        string header = reader.ReadLine();
                        if (string.IsNullOrEmpty(header))
                        {
                            break;
                        }
                        if (header.StartsWith("Origin:", StringComparison.OrdinalIgnoreCase))
                        {
                            origin = header.Substring(7).Trim();
                        }
                    }

                    string corsHeaders = BuildCorsHeaders(origin);

                    if (method == "OPTIONS")
                    {
                        string resp = "HTTP/1.1 204 No Content\r\n" + corsHeaders + "Connection: close\r\n\r\n";
                        byte[] bytes = Encoding.ASCII.GetBytes(resp);
                        stream.Write(bytes, 0, bytes.Length);
                    }
                    else if (method == "GET" && (path == "/hardware" || path == "/"))
                    {
                        byte[] bodyBytes = Encoding.UTF8.GetBytes(json);
                        string head = "HTTP/1.1 200 OK\r\n" +
                                      "Content-Type: application/json; charset=utf-8\r\n" +
                                      "Content-Length: " + bodyBytes.Length + "\r\n" +
                                      "Cache-Control: no-store\r\n" +
                                      "X-Content-Type-Options: nosniff\r\n" +
                                      corsHeaders +
                                      "Connection: close\r\n\r\n";
                        byte[] headBytes = Encoding.ASCII.GetBytes(head);
                        stream.Write(headBytes, 0, headBytes.Length);
                        stream.Write(bodyBytes, 0, bodyBytes.Length);
                    }
                    else
                    {
                        byte[] errBytes = Encoding.UTF8.GetBytes("{\"error\":\"Not found\"}");
                        string head = "HTTP/1.1 404 Not Found\r\n" +
                                      "Content-Type: application/json\r\n" +
                                      "Content-Length: " + errBytes.Length + "\r\n" +
                                      corsHeaders +
                                      "Connection: close\r\n\r\n";
                        byte[] headBytes = Encoding.ASCII.GetBytes(head);
                        stream.Write(headBytes, 0, headBytes.Length);
                        stream.Write(errBytes, 0, errBytes.Length);
                    }
                    stream.Flush();
                }
            }
            catch
            {
                // Ignore aborted client sockets
            }
            finally
            {
                client.Close();
            }
        }

        private static string BuildCorsHeaders(string origin)
        {
            if (string.IsNullOrEmpty(origin))
            {
                return "";
            }

            bool allowed =
                Regex.IsMatch(origin, @"^https://[^\s]+$", RegexOptions.IgnoreCase) ||
                Regex.IsMatch(origin, @"^http://(localhost|127\.0\.0\.1)(:\d+)?$", RegexOptions.IgnoreCase);

            if (!allowed)
            {
                return "";
            }

            return "Access-Control-Allow-Origin: " + origin + "\r\n" +
                   "Vary: Origin\r\n" +
                   "Access-Control-Allow-Private-Network: true\r\n" +
                   "Access-Control-Allow-Methods: GET, OPTIONS\r\n" +
                   "Access-Control-Allow-Headers: Content-Type, Access-Control-Request-Private-Network\r\n" +
                   "Access-Control-Max-Age: 600\r\n";
        }

        private static string BuildJson(HardwareSnapshot hw)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"cpuRaw\":\"").Append(EscapeJson(hw.CpuRaw)).Append("\",");
            sb.Append("\"gpusRaw\":[");
            for (int i = 0; i < hw.GpusRaw.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("\"").Append(EscapeJson(hw.GpusRaw[i])).Append("\"");
            }
            sb.Append("],");
            sb.Append("\"threads\":").Append(hw.Threads).Append(",");
            sb.Append("\"ramGB\":").Append(hw.RamGB).Append(",");
            sb.Append("\"freeStorageGB\":").Append(hw.FreeStorageGB).Append(",");
            sb.Append("\"totalStorageGB\":").Append(hw.TotalStorageGB).Append(",");
            sb.Append("\"hasSSD\":").Append(hw.HasSSD ? "true" : "false").Append(",");
            sb.Append("\"os\":\"").Append(EscapeJson(hw.Os)).Append("\"}");
            return sb.ToString();
        }

        private static string EscapeJson(string input)
        {
            if (string.IsNullOrEmpty(input)) return "";
            return input
                .Replace("\\", "\\\\")
                .Replace("\"", "\\\"")
                .Replace("\r", " ")
                .Replace("\n", " ")
                .Replace("\t", " ");
        }

        private static string CollapseWhitespace(string value)
        {
            return Regex.Replace(value ?? "", @"\s+", " ").Trim();
        }
    }
}
