// Springs a red block across a window with SpringScalarNaturalMotionAnimation and reads where it is from the screen.
// The composition API doesn't hand an animated value back, so the pixels are the only honest reading.
// Usage: SpringCheck.exe <samples.json>. fit.mts reads the file.
using System.Diagnostics;
using System.Numerics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.UI.Composition;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;

namespace SpringCheck;

record Case(string Name, double PeriodMilliseconds, double DampingRatio);
record Reading(string Name, double PeriodMilliseconds, double DampingRatio, float From, float To, List<double[]> Samples);

static class Program
{
    public static string Out = "";

    [STAThread]
    static void Main(string[] args)
    {
        Out = Path.GetFullPath(args[0]);
        WinRT.ComWrappersSupport.InitializeComWrappers();
        Application.Start(start =>
        {
            SynchronizationContext.SetSynchronizationContext(new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread()));
            new App();
        });
    }
}

partial class App : Application
{
    const float From = 100, To = 450;
    const int Block = 20, Width = 1000, Height = 300, Seconds = 6;
    Window? window;

    static readonly Case[] Cases =
    [
        new("loose, 400 ms", 400, 0.2),
        new("loose, 200 ms", 200, 0.2),
        new("firmer, 200 ms", 200, 0.5),
        new("OuroTokens.Spring", Ouro.UI.Hx.Tokens.OuroTokens.Spring.PeriodMilliseconds, Ouro.UI.Hx.Tokens.OuroTokens.Spring.DampingRatio),
    ];

    protected override async void OnLaunched(LaunchActivatedEventArgs _)
    {
        try
        {
            var root = new Grid { Background = new SolidColorBrush(Microsoft.UI.Colors.White) };
            window = new Window { Content = root, ExtendsContentIntoTitleBar = true };
            window.AppWindow.MoveAndResize(new(0, 0, Width, Height));
            ((OverlappedPresenter)window.AppWindow.Presenter).IsAlwaysOnTop = true;
            window.Activate();
            await Task.Delay(2000);

            var compositor = ElementCompositionPreview.GetElementVisual(root).Compositor;
            var origin = new Native.Point();
            Native.ClientToScreen(WinRT.Interop.WindowNative.GetWindowHandle(window), ref origin);
            var scale = (float)root.XamlRoot.RasterizationScale;

            var readings = new List<Reading>();
            foreach (var c in Cases)
            {
                // A new block each time: a stopped one stays where its last spring left it, even with its old Offset set again.
                var block = compositor.CreateSpriteVisual();
                block.Size = new Vector2(Block, 80);
                block.Offset = new Vector3(From, 100, 0);
                block.Brush = compositor.CreateColorBrush(Microsoft.UI.Colors.Red);
                ElementCompositionPreview.SetElementChildVisual(root, block);
                await Task.Delay(700);

                var spring = compositor.CreateSpringScalarAnimation();
                spring.Period = TimeSpan.FromMilliseconds(c.PeriodMilliseconds);
                spring.DampingRatio = (float)c.DampingRatio;
                spring.FinalValue = To;
                var clock = Stopwatch.StartNew();
                var rolling = new TaskCompletionSource();
                var film = Task.Run(() => Film(clock, rolling, origin.X, origin.Y + (int)(140 * scale), (int)(Width * scale), scale));
                await Task.WhenAny(rolling.Task, film); // film ends first only when it failed, and `await film` says how
                block.StartAnimation("Offset.X", spring);
                readings.Add(new(c.Name, c.PeriodMilliseconds, c.DampingRatio, From, To, await film));
            }
            File.WriteAllText(Program.Out, JsonSerializer.Serialize(readings, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
            Environment.Exit(0);
        }
        catch (Exception error)
        {
            File.WriteAllText(Program.Out + ".error.txt", error.ToString());
            Environment.Exit(1);
        }
    }

    /// <summary>[milliseconds, the block's left edge in effective pixels], one row per screen read that found the block.</summary>
    static unsafe List<double[]> Film(Stopwatch clock, TaskCompletionSource rolling, int x, int y, int width, float scale)
    {
        var samples = new List<double[]>();
        var screen = Native.GetDC(0);
        var memory = Native.CreateCompatibleDC(screen);
        var header = new Native.BitmapInfo { Size = 40, Width = width, Height = -1, Planes = 1, BitCount = 32 };
        var bitmap = Native.CreateDIBSection(screen, ref header, 0, out var bits, 0, 0);
        Native.SelectObject(memory, bitmap);
        while (clock.Elapsed.TotalSeconds < Seconds)
        {
            var before = clock.Elapsed.TotalMilliseconds;
            if (!Native.BitBlt(memory, 0, 0, width, 1, screen, x, y, 0x00CC0020)) throw new InvalidOperationException("The screen can't be read.");
            Native.GdiFlush();
            var at = (before + clock.Elapsed.TotalMilliseconds) / 2;
            var pixels = new ReadOnlySpan<uint>((void*)bits, width);
            int first = -1, last = -1;
            for (var i = 0; i < width; i++)
            {
                if ((pixels[i] & 0xFFFFFF) is var p && (p >> 16) > 200 && ((p >> 8) & 0xFF) < 128 && (p & 0xFF) < 128)
                {
                    if (first < 0) first = i;
                    last = i;
                }
            }
            if (first >= 0) samples.Add([Math.Round(at, 2), Math.Round(((first + last + 1) / 2.0) / scale - Block / 2.0, 2)]);
            if (samples.Count > 0) rolling.TrySetResult();
            Thread.Sleep(4);
        }
        Native.DeleteDC(memory);
        Native.DeleteObject(bitmap);
        Native.ReleaseDC(0, screen);
        return samples;
    }
}

static partial class Native
{
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    public struct BitmapInfo { public int Size, Width, Height; public short Planes, BitCount; public int Compression, SizeImage, XPels, YPels, ClrUsed, ClrImportant, Colors; }

    [DllImport("user32.dll")] public static extern bool ClientToScreen(nint window, ref Point point);
    [DllImport("user32.dll")] public static extern nint GetDC(nint window);
    [DllImport("user32.dll")] public static extern int ReleaseDC(nint window, nint dc);
    [DllImport("gdi32.dll")] public static extern nint CreateCompatibleDC(nint dc);
    [DllImport("gdi32.dll")] public static extern nint CreateDIBSection(nint dc, ref BitmapInfo info, uint usage, out nint bits, nint section, uint offset);
    [DllImport("gdi32.dll")] public static extern nint SelectObject(nint dc, nint thing);
    [DllImport("gdi32.dll")] public static extern bool BitBlt(nint to, int x, int y, int width, int height, nint from, int fromX, int fromY, uint how);
    [DllImport("gdi32.dll")] public static extern bool GdiFlush();
    [DllImport("gdi32.dll")] public static extern bool DeleteDC(nint dc);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(nint thing);
}
