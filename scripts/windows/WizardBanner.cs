// Build-time helper only. NSIS's welcome and finish controls require a BMP.
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

internal static class WizardBanner {
    private static void Main(string[] args) {
        // Twice the standard 164x314 wizard dimensions, for high-DPI displays.
        using (var surface = new Bitmap(328, 628, PixelFormat.Format24bppRgb))
        using (var logo = Image.FromFile(args[0]))
        using (var canvas = Graphics.FromImage(surface)) {
            canvas.Clear(Color.FromArgb(13, 18, 32));
            canvas.InterpolationMode = InterpolationMode.HighQualityBicubic;
            canvas.PixelOffsetMode = PixelOffsetMode.HighQuality;
            canvas.DrawImage(logo, new Rectangle(18, 168, 292, 292));
            surface.Save(args[1], ImageFormat.Bmp);
        }
    }
}
