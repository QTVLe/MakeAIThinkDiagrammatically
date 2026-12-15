using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly:AssemblyTitle("Weave")]
[assembly:AssemblyProduct("Weave")]
[assembly:AssemblyDescription("Local string diagram workspace")]
[assembly:AssemblyVersion("2.10.0.0")]
[assembly:AssemblyFileVersion("2.10.0.0")]

public sealed class WeaveWindow : Form {
    const string Address = "http://127.0.0.1:43128/";
    readonly string root = Path.GetDirectoryName(typeof(WeaveWindow).Assembly.Location);
    readonly bool manual;
    readonly Button open, demo, copy;
    readonly Label detail, status, lamp;
    readonly Color ink = Color.FromArgb(26,40,67);
    readonly Color muted = Color.FromArgb(77,96,126);
    readonly Color blue = Color.FromArgb(49,94,210);
    readonly Color green = Color.FromArgb(0,122,111);
    readonly Color warning = Color.FromArgb(154,65,34);
    Process host, rehearsal;
    bool closing, ready, trouble;
    string app { get { return Path.Combine(root,"App"); } }
    string engine { get { return Path.Combine(app,"node.exe"); } }

    public WeaveWindow(bool manualStart) {
        manual = manualStart;
        Text = "Weave 2.10 Lab";
        Icon = Icon.ExtractAssociatedIcon(typeof(WeaveWindow).Assembly.Location);
        SuspendLayout();
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        Font = new Font("Segoe UI",10F);
        AutoScaleDimensions = new SizeF(96F,96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        BackColor = Color.White;
        ClientSize = new Size(484,429);
        Bitmap mark;
        using(var source=typeof(WeaveWindow).Assembly.GetManifestResourceStream("WeaveLogo.png"))
        using(var img=Image.FromStream(source))mark=new Bitmap(img);
        var logo = new PictureBox { Image=mark, SizeMode=PictureBoxSizeMode.Zoom,
            Bounds=new Rectangle(25,23,42,42) };
        Controls.Add(logo);
        Caption("Weave",74,19,150,44,22,true,ink);
        Caption("2.10 LAB",301,31,152,25,9,true,muted).TextAlign=ContentAlignment.MiddleRight;
        Line(83);
        lamp = Caption("●",26,99,22,27,12,false,green);
        status = Caption("Starting your local workspace…",51,99,413,27,12,true,ink);
        Caption("Keep this window open while you work in the browser.",28,131,431,29,10,false,muted);
        open = ActionButton("Open canvas",28,171,428,46,true);
        demo = ActionButton("Try MCP demo",28,233,207,39,false);
        copy = ActionButton("Copy MCP setup",249,233,207,39,false);
        detail = Caption("A local preview demo is available without an AI account.",28,285,428,64,10,false,muted);
        detail.TextAlign=ContentAlignment.TopLeft;
        Line(356);
        var guide=ActionButton("Quick start",28,371,131,38,false);
        var quit=ActionButton("Quit Weave",320,371,136,38,false);
        open.Click += delegate {
            if(ready) Browse(Address);
            else Browse(Path.Combine(root,"Offline","Weave-Lab.html"));
        };
        demo.Click += delegate { Rehearse(); };
        copy.Click += delegate {
            try {
                Clipboard.SetText(SetupJson());
                Note("Copied the local MCP configuration. Only give it to a client you trust. It points to this extracted folder.");
            } catch { Note("Windows couldn't copy the setup. Close other clipboard prompts and try again."); }
        };
        guide.Click += delegate { Browse(Path.Combine(root,"Quick start.html")); };
        quit.Click += delegate { Close(); };
        AcceptButton = open;
        open.Enabled = demo.Enabled = copy.Enabled = false;
        Shown += delegate { StartRoom(); };
        FormClosing += delegate {
            closing=true;
            StopProcess(rehearsal);
            StopProcess(host);
        };
        ResumeLayout();
    }
    void Line(int y) {
        Controls.Add(new Panel { BackColor=Color.FromArgb(225,232,246),Bounds=new Rectangle(0,y,485,1) });
    }
    Label Caption(string text,int x,int y,int w,int h,float size,bool bold,Color color) {
        var label=new Label { Text=text,Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular),
            Bounds=new Rectangle(x,y,w,h),ForeColor=color,TextAlign=ContentAlignment.MiddleLeft,
            UseMnemonic=false,AutoSize=false };
        Controls.Add(label);
        return label;
    }
    Button ActionButton(string text,int x,int y,int w,int h,bool primary) {
        var b=new Button { Text=text,Bounds=new Rectangle(x,y,w,h),FlatStyle=FlatStyle.Flat,
            Font=new Font("Segoe UI",primary?11F:10F,FontStyle.Bold),
            BackColor=primary?blue:Color.FromArgb(239,244,255),ForeColor=primary?Color.White:blue,
            Cursor=Cursors.Hand,UseVisualStyleBackColor=false };
        b.FlatAppearance.BorderSize=0;
        b.FlatAppearance.MouseOverBackColor=primary?Color.FromArgb(40,77,178):Color.FromArgb(222,232,255);
        b.FlatAppearance.MouseDownBackColor=primary?Color.FromArgb(33,66,153):Color.FromArgb(205,219,250);
        Controls.Add(b);
        return b;
    }
    void Note(string s) { detail.Text=s; }
    void Ui(Action work) {
        if(closing||IsDisposed)return;
        try { BeginInvoke((Action)delegate { if(!closing)work(); }); }
        catch(InvalidOperationException) {}
    }
    public string SetupJson() {
        return new JavaScriptSerializer().Serialize(new {
            mcpServers=new { weave=new { command=engine, args=new [] { Path.Combine(app,"mcp.cjs") } } }
        });
    }
    void Browse(string path) {
        try { Process.Start(new ProcessStartInfo(path) { UseShellExecute=true }); }
        catch { Note(path==Address?"Open "+Address+" in your browser.":"Open the file from your extracted Weave folder."); }
    }
    Process Worker(string script) {
        var info=new ProcessStartInfo(engine,script) { WorkingDirectory=app,UseShellExecute=false,
            CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true };
        foreach(string key in new [] {"NODE_OPTIONS","NODE_PATH","WEAVE_TEST_PROFILE","WEAVE_TEST_PORT",
            "WEAVE_ADVICE_SLOT","WEAVE_INSPECT_ONLY"})info.EnvironmentVariables.Remove(key);
        return new Process { StartInfo=info,EnableRaisingEvents=true };
    }
    void StopProcess(Process p) {
        if(p==null)return;
        try {
            if(!p.HasExited) {
                try { p.StandardInput.Close(); } catch(IOException) {}
                if(!p.WaitForExit(4300)) { p.Kill(); p.WaitForExit(1200); }
            }
        } catch(InvalidOperationException) {}
          catch(System.ComponentModel.Win32Exception) {}
        p.Dispose();
    }
    void Fail(string hint) {
        if(trouble)return;
        trouble=true;ready=false;
        lamp.ForeColor=warning;
        status.Text="The local room is unavailable";
        Note(hint);
        demo.Enabled=copy.Enabled=false;
        open.Text="Open offline editor";
        open.Enabled=File.Exists(Path.Combine(root,"Offline","Weave-Lab.html"));
    }
    void StartRoom() {
        try {
            host=Worker("host.cjs");
            host.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs e) {
                if(e.Data=="WEAVE_READY")Ui(delegate {
                    if(trouble||host.HasExited)return;
                    ready=true;
                    status.Text="Running on this computer";
                    Note("The demo proposes one move for you to review. It works offline and uses no AI account.");
                    open.Enabled=demo.Enabled=copy.Enabled=true;
                    open.Focus();
                    if(!manual)Browse(Address);
                });
                if(e.Data=="WEAVE_ERROR PORT")Ui(delegate { Fail("Port 43128 is busy. Close any other copy of Weave 2.10 and restart, or use the offline editor."); });
                if(e.Data=="WEAVE_ERROR ACCESS")Ui(delegate { Fail("Check that Windows can save data in your local profile. You can still use the offline editor."); });
            };
            host.Exited+=delegate { Ui(delegate { Fail("Extract the entire ZIP to a local folder. If it still won't start, see Quick start for recovery options."); }); };
            host.Start();
            host.BeginOutputReadLine();
            host.BeginErrorReadLine();
        } catch { Fail("Extract the entire ZIP and keep the App folder beside Weave.exe. You can also open the offline editor."); }
    }
    void Rehearse() {
        if(!ready||!demo.Enabled)return;
        demo.Enabled=false;
        Note("Looking for one local move to preview…");
        try {
            if(rehearsal!=null)rehearsal.Dispose();
            rehearsal=Worker("demo.cjs");
            var p=rehearsal;
            p.Exited+=delegate { Ui(delegate {
                if(!ready)return;
                demo.Enabled=true;
                Note(p.ExitCode==0?"Review the proposal in the canvas. You can preview it, accept it or dismiss it.":
                    "Finish any open review, open the Naturality example, press Esc and try again with Preview first enabled.");
            }); };
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            p.StandardInput.Close();
        } catch { demo.Enabled=ready; Note("The demo couldn't start. Please check that you extracted the whole ZIP."); }
    }
    [STAThread] public static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool background=Array.IndexOf(args,"--stdio")>=0;
        bool manual=background||Array.IndexOf(args,"--no-open")>=0;
        using(var window=new WeaveWindow(manual)) {
            if(background) {
                // Optional parent-managed lifetime for local clients. Show no
                // window and close the host when the parent closes its pipe.
                window.Opacity=0;
                window.ShowInTaskbar=false;
                window.Shown+=delegate {
                    window.Hide();
                    ThreadPool.QueueUserWorkItem(delegate {
                        try { Console.OpenStandardInput().ReadByte(); } catch {}
                        window.Ui(window.Close);
                    });
                };
            }
            Application.Run(window);
        }
    }
}
