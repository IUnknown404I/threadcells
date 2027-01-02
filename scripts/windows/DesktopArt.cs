using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class DesktopStyle {
    public static readonly Color Base = Color.FromArgb(11, 17, 24);
    public static readonly Color Panel = Color.FromArgb(19, 29, 40);
    public static readonly Color Hover = Color.FromArgb(33, 48, 62);
    public static readonly Color Ink = Color.FromArgb(239, 246, 250);
    public static readonly Color Muted = Color.FromArgb(175, 194, 209);
    public static readonly Color Mint = Color.FromArgb(87, 232, 194);
    public static readonly Color Amber = Color.FromArgb(255, 193, 107);

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    public static void Dark(Form form) {
        int enabled = 1;
        DwmSetWindowAttribute(form.Handle, 20, ref enabled, 4);
    }

    public static Button Button(string label, bool primary, Action click, string symbol = null) {
        var b = new DesktopSettings.ActionButton {
            Primary = primary,
            Symbol = symbol, Pill = symbol != null,
            AutoSize = symbol == null, AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(14, 7, 14, 7), Margin = new Padding(4),
            Text = label, UseMnemonic = false, FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand,
            Font = new Font("Segoe UI", 10, FontStyle.Bold),
            BackColor = primary ? Mint : Hover, ForeColor = primary ? Base : Ink
        };
        b.FlatAppearance.BorderSize = 0;
        b.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(125, 247, 211) : Color.FromArgb(47, 67, 84);
        b.Click += delegate { click(); };
        return b;
    }
}

// Keep the startup surface independent of both Chromium and the server.
internal sealed class DesktopArt : Panel {
    readonly Timer animation = new Timer { Interval = 40 };
    float centerY;
    string caption, detail;
    bool busy, failed;
    float tick;

    public DesktopArt() {
        Dock = DockStyle.Fill;
        DoubleBuffered = true;
        BackColor = DesktopStyle.Base;
        animation.Tick += delegate {
            tick += .045f;
            int radius = (int)Math.Ceiling(170 * ScaleFactor);
            Invalidate(new Rectangle(Width/2 - radius, (int)centerY - radius, 2 * radius, 2 * radius));
        };
        VisibleChanged += delegate { animation.Enabled = Visible && busy && SystemInformation.IsMenuAnimationEnabled; };
    }

    protected override void Dispose(bool disposing) {
        if (disposing) animation.Dispose();
        base.Dispose(disposing);
    }

    public void Set(string title, string message, bool working, bool error, params Button[] buttons) {
        caption = title;
        detail = message;
        AccessibleName = title + " " + message;
        failed = error;
        busy = working;
        animation.Enabled = Visible && working && SystemInformation.IsMenuAnimationEnabled;
        SuspendLayout();
        while (Controls.Count > 0) Controls[0].Dispose();
        Controls.AddRange(buttons);
        ResumeLayout(true);
        Invalidate();
    }

    float ScaleFactor { get; set; }
    protected override void OnLayout(LayoutEventArgs e) {
        base.OnLayout(e);
        // Measure the actual localized buttons. A flow panel's default minimum
        // width can leave invisible space on the right of a single short label.
        int height = LogicalToDeviceUnits(46);
        int gap = LogicalToDeviceUnits(10);
        int rowWidth = 0;
        foreach (Control button in Controls) {
            int text = TextRenderer.MeasureText(button.Text, button.Font).Width;
            button.Size = new Size(Math.Min(Width, text + LogicalToDeviceUnits(72)), height);
            rowWidth += button.Width + gap;
        }
        rowWidth -= gap;
        bool stack = rowWidth > Width - 2 * gap;
        int groupHeight = Controls.Count == 0 ? 0 : stack ? Controls.Count * (height + gap) - gap : height;
        // The ring starts 157 units above the origin and actions start 111 below.
        // Reserve the actual button height, including a second row at high DPI.
        float available = Math.Max(1, Height - groupHeight - 24);
        ScaleFactor = Math.Min(DeviceDpi / 96f, Math.Min(Width / 610f, available / 280f));
        float scale = ScaleFactor;
        float bottom = Controls.Count == 0 ? 123 * scale : 111 * scale + groupHeight;
        centerY = (Height + 157 * scale - bottom) / 2f;
        int y = (int)Math.Round(centerY + 111 * scale);
        int x = (Width - rowWidth) / 2;
        foreach (Control button in Controls) {
            button.Location = new Point(stack ? (Width - button.Width) / 2 : x, y);
            if (stack) y += height + gap;
            else x += button.Width + gap;
        }
    }
    protected override void OnResize(EventArgs e) {
        base.OnResize(e);
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e) {
        if (Width < 5 || Height < 5) return;
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TranslateTransform(Width/2f, centerY);
        g.ScaleTransform(ScaleFactor, ScaleFactor);
        Color mint = failed ? DesktopStyle.Amber : DesktopStyle.Mint;
        Color cyan = Color.FromArgb(61, 200, 246);
        using (var shape = new GraphicsPath()) {
            shape.AddEllipse(-315, -249, 630, 370);
            using (var glow = new PathGradientBrush(shape)) {
                glow.CenterColor = Color.FromArgb(26, mint);
                glow.SurroundColors = new [] { Color.Transparent };
                g.FillPath(glow, shape);
            }
        }
        using (var dot = new SolidBrush(Color.FromArgb(32, mint))) {
            for (int x = -20; x <= 20; x++)
                for (int y = -7; y <= 7; y++) {
                    double radius = x*x/400.0 + y*y/49.0;
                    if (radius > 1) continue;
                    dot.Color = Color.FromArgb((int)(46*(1-radius)), mint);
                    g.FillEllipse(dot, x * 14, y * 14 - 73, 2, 2);
                }
        }
        g.TranslateTransform(0, -74);
        using (var ring = new Pen(Color.FromArgb(50, mint))) {
            ring.DashPattern = new float[] { 1, 5 };
            g.DrawEllipse(ring, -83, -83, 166, 166);
        }
        for (int side = -1; side <= 1; side += 2) {
            var state = g.Save();
            g.RotateTransform(side * 38);
            Color tone = side == 1 ? mint : cyan;
            using (var pen = new Pen(tone)) {
                for (int i = 0; i < 9; i++) {
                    float ry = 18 + i * 1.25f;
                    pen.Color = Color.FromArgb(i == 4 ? 240 : 88, tone);
                    pen.Width = i == 4 ? 1.8f : .8f;
                    g.DrawEllipse(pen, -63 + i, -ry, 126 - 2*i, ry*2);
                }
            }
            float px = 59 * (float)Math.Cos(tick * side + 1);
            float py = 23 * (float)Math.Sin(tick * side + 1);
            using (var glow = new SolidBrush(Color.FromArgb(55, tone))) g.FillEllipse(glow, px-7, py-7, 14, 14);
            g.FillEllipse(Brushes.White, px-2.6f, py-2.6f, 5.2f, 5.2f);
            g.Restore(state);
        }
        g.TranslateTransform(0, 74);
        using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter })
        using (var title = new Font("Segoe UI", 29, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var body = new Font("Segoe UI", 15, FontStyle.Regular, GraphicsUnit.Pixel))
        using (var ink = new SolidBrush(DesktopStyle.Ink))
        using (var muted = new SolidBrush(DesktopStyle.Muted)) {
            g.DrawString(caption, title, ink, new RectangleF(-300, 15, 600, 46), format);
            g.DrawString(detail, body, muted, new RectangleF(-274, 59, 548, 44), format);
        }
        if (busy) {
            using (var line = new Pen(DesktopStyle.Hover, 3)) g.DrawLine(line, -96, 121, 96, 121);
            float x = 74 * (float)Math.Sin(tick * 1.5);
            using (var line = new Pen(mint, 3)) g.DrawLine(line, x-22, 121, x+22, 121);
        }
    }
}

internal sealed class DesktopMenuRenderer : ToolStripProfessionalRenderer {
    public DesktopMenuRenderer() { RoundedEdges = false; }
    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { e.Graphics.Clear(DesktopStyle.Panel); }
    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) {
        using (var p = new Pen(DesktopStyle.Hover)) e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width-1, e.ToolStrip.Height-1);
    }
    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e) {
        using (var p = new Pen(DesktopStyle.Hover)) e.Graphics.DrawLine(p, 8, 3, e.Item.Width-8, 3);
    }
    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
        e.Graphics.Clear(e.Item.Selected ? DesktopStyle.Hover : DesktopStyle.Panel);
    }
    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e) {
        e.TextColor = e.Item.Enabled ? e.Item.ForeColor : DesktopStyle.Muted;
        string symbol = e.Item.Tag as string;
        if (e.ToolStrip is ContextMenuStrip) {
            int left = symbol == null ? 14 : 42;
            e.TextRectangle = new Rectangle(left, 0, e.Item.Width-left-10, e.Item.Height);
            e.TextFormat = TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding;
        }
        if (symbol != null && e.ToolStrip is ContextMenuStrip) {
            using (var font = new Font("Segoe MDL2 Assets", 11)) {
                TextRenderer.DrawText(e.Graphics, symbol, font, new Rectangle(6, 0, 32, e.Item.Height),
                    e.Item.Enabled && e.Item.ForeColor == DesktopStyle.Ink ? DesktopStyle.Muted : e.TextColor,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            }
        }
        if (e.ToolStrip is ContextMenuStrip && symbol == null && !e.Item.Enabled) {
            TextRenderer.DrawText(e.Graphics, e.Text, e.TextFont, e.TextRectangle, DesktopStyle.Muted, e.TextFormat);
            return;
        }
        base.OnRenderItemText(e);
    }
    protected override void OnRenderButtonBackground(ToolStripItemRenderEventArgs e) {
        if (e.Item.Selected || (e.Item is ToolStripButton && ((ToolStripButton)e.Item).Pressed))
            using (var brush = new SolidBrush(DesktopStyle.Hover))
                e.Graphics.FillRectangle(brush, new Rectangle(Point.Empty, e.Item.Size));
    }
}
