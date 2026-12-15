// Test-only driver. Load the packaged form from the extracted assembly,
// keep it invisible, exercise real controls and capture its rendered layout.
using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
using System.Text;

static class CheckLauncher {
    static Button Find(Form form,string name) {
        foreach(Control c in form.Controls)if(c is Button&&c.Text==name)return (Button)c;
        throw new Exception("Missing "+name);
    }
    [STAThread] public static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        Type t=Assembly.LoadFrom(args[0]).GetType("WeaveWindow");
        int result=1;
        using(var form=(Form)Activator.CreateInstance(t,new object[] { true })) {
            form.Opacity=0;
            form.ShowInTaskbar=false;
            var demo=Find(form,"Try MCP demo");
            var timer=new Timer { Interval=150 };
            var start=DateTime.Now;
            int phase=0;
            timer.Tick+=delegate {
                if((DateTime.Now-start).TotalSeconds>24) {
                    Console.Error.WriteLine("Launcher test timeout at phase "+phase);
                    timer.Stop();form.Close();return;
                }
                if(!demo.Enabled)return;
                if(phase==0){
                    if(!Find(form,"Open canvas").Enabled||!Find(form,"Copy MCP setup").Enabled)
                        throw new Exception("Ready controls missing");
                    using(var image=new Bitmap(form.Width,form.Height)){
                        form.DrawToBitmap(image,new Rectangle(new Point(0,0),image.Size));
                        image.Save(args[1],System.Drawing.Imaging.ImageFormat.Png);
                    }
                    Console.WriteLine(t.GetMethod("SetupJson").Invoke(form,null));
                    phase=1;
                    demo.PerformClick();
                } else {
                    foreach(Control c in form.Controls)
                        if(c.Text.Contains("Review the proposal"))result=0;
                    timer.Stop();
                    Find(form,"Quit Weave").PerformClick();
                }
            };
            form.Shown+=delegate { timer.Start(); };
            Application.Run(form);
            timer.Dispose();
        }
        return result;
    }
}
