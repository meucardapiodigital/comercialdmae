@echo off
rem Lima Tech - Impressao direta: instala o programa que imprime as comandas sem a janela do navegador.
setlocal
set "LT_ARQ=%~f0"
set "LT_PS=%TEMP%\lima-tech-impressao.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:LT_ARQ); $m='#----'+'INSTALADOR----'; [IO.File]::WriteAllText($env:LT_PS,$t.Substring($t.IndexOf($m)))"
powershell -NoProfile -ExecutionPolicy Bypass -File "%LT_PS%"
del "%LT_PS%" >nul 2>nul
echo.
if not defined LT_PASTA pause
exit /b
#----INSTALADOR----
$ErrorActionPreference='Stop'
Write-Host ''; Write-Host '  LIMA TECH - IMPRESSAO DIRETA'; Write-Host '  Instalando, aguarde...'; Write-Host ''
try {
  $pasta=if($env:LT_PASTA){ $env:LT_PASTA } else { Join-Path $env:LOCALAPPDATA 'LimaTechImpressao' }
  $exe=Join-Path $pasta 'LimaTechImpressao.exe'; $null=New-Item -ItemType Directory -Force $pasta
  Get-Process LimaTechImpressao -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } | Stop-Process -Force
  Start-Sleep -Milliseconds 600
  if(Test-Path $exe){ Remove-Item $exe -Force }
  $codigo=@'
// Lima Tech - Impressao direta
// Programa pequeno que fica ao lado do relogio. Recebe a comanda do painel (so neste computador) e manda
// direto para a impressora de bobina, sem a janela do navegador.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class Programa {
  const string VERSAO = "1.0";
  const string ORIGEM = "https://meucardapiodigital.github.io";   // so os paineis da Lima Tech podem imprimir
  const int LIMITE = 512 * 1024;
  static string pasta, arquivoTeste, origemTeste; static int porta = 8799;
  static readonly object trava = new object();
  static NotifyIcon icone;

  [STAThread]
  static void Main(string[] args) {
    for (int i = 0; i + 1 < args.Length; i += 2) {   // opcoes usadas so para testar sem impressora
      if (args[i] == "--porta") porta = int.Parse(args[i + 1]);
      if (args[i] == "--arquivo") arquivoTeste = args[i + 1];
      if (args[i] == "--origem") origemTeste = args[i + 1];
    }
    bool novo; var unico = new Mutex(true, "LimaTechImpressao" + porta, out novo); if (!novo) return;
    pasta = Path.GetDirectoryName(Application.ExecutablePath);
    var ouvinte = new HttpListener(); ouvinte.Prefixes.Add("http://localhost:" + porta + "/");
    try { ouvinte.Start(); } catch (Exception e) { Registra("nao iniciou: " + e.Message); MessageBox.Show("A impressao direta nao conseguiu iniciar.\n" + e.Message, "Lima Tech"); return; }
    var t = new Thread(delegate() { while (true) { HttpListenerContext c; try { c = ouvinte.GetContext(); } catch { return; } ThreadPool.QueueUserWorkItem(delegate { Atende(c); }); } });
    t.IsBackground = true; t.Start();
    icone = new NotifyIcon { Icon = SystemIcons.Application, Text = "Lima Tech - Impressao direta", Visible = true };
    var menu = new ContextMenuStrip(); icone.ContextMenuStrip = menu;
    menu.Opening += delegate { MontaMenu(menu); }; MontaMenu(menu);
    Application.Run(); icone.Visible = false; GC.KeepAlive(unico);
  }

  static void MontaMenu(ContextMenuStrip menu) {
    menu.Items.Clear(); string atual = Escolhida(null);
    menu.Items.Add(new ToolStripMenuItem(atual == null ? "Nenhuma impressora de bobina encontrada" : "Impressora: " + atual) { Enabled = false });
    var lista = new ToolStripMenuItem("Escolher impressora");
    foreach (string n in Impressoras()) { string nome = n; var it = new ToolStripMenuItem(nome) { Checked = nome == atual }; it.Click += delegate { Guarda(nome); }; lista.DropDownItems.Add(it); }
    menu.Items.Add(lista);
    var teste = new ToolStripMenuItem("Imprimir teste"); teste.Click += delegate {
      try { Imprime(Escolhida(null), Encoding.ASCII.GetBytes("\x1b@Lima Tech\nImpressao direta funcionando!\n\x1b" + "d\x04\x1dVB\0")); } catch (Exception e) { MessageBox.Show(e.Message, "Lima Tech"); } };
    menu.Items.Add(teste);
    var sair = new ToolStripMenuItem("Fechar"); sair.Click += delegate { Application.Exit(); }; menu.Items.Add(sair);
  }

  static bool OrigemOk(string o) { return o == ORIGEM || (origemTeste != null && o == origemTeste); }

  static void Atende(HttpListenerContext c) {
    var r = c.Response; int codigo = 200; var saida = new Dictionary<string, object>();
    try {
      string origem = c.Request.Headers["Origin"];
      if (!OrigemOk(origem)) { codigo = 403; saida["erro"] = "origem"; }
      else {
        r.AddHeader("Access-Control-Allow-Origin", origem); r.AddHeader("Vary", "Origin");
        r.AddHeader("Access-Control-Allow-Methods", "GET, POST"); r.AddHeader("Access-Control-Allow-Headers", "Content-Type");
        r.AddHeader("Access-Control-Allow-Private-Network", "true"); r.AddHeader("Access-Control-Max-Age", "600");
        string caminho = c.Request.Url.AbsolutePath, pedida = c.Request.QueryString["impressora"];
        if (c.Request.HttpMethod == "OPTIONS") codigo = 204;
        else if (caminho == "/status" && c.Request.HttpMethod == "GET") {
          string n = Escolhida(pedida); saida["ok"] = true; saida["versao"] = VERSAO; saida["impressora"] = n; saida["lista"] = Impressoras(); saida["desligada"] = n != null && Desligada(n);
        }
        else if (caminho == "/imprimir" && c.Request.HttpMethod == "POST") {
          var m = new MemoryStream(); var b = new byte[8192]; int q;
          while ((q = c.Request.InputStream.Read(b, 0, b.Length)) > 0) { m.Write(b, 0, q); if (m.Length > LIMITE) throw new Exception("comanda grande demais"); }
          if (m.Length == 0) throw new Exception("comanda vazia");
          string n = Escolhida(pedida); lock (trava) Imprime(n, m.ToArray());
          saida["ok"] = true; saida["impressora"] = n; saida["desligada"] = n != null && Desligada(n);
        }
        else { codigo = 404; saida["erro"] = "caminho"; }
      }
    } catch (Exception e) { codigo = 500; saida["erro"] = e.Message; Registra(e.Message); }
    try {
      r.StatusCode = codigo; r.ContentType = "application/json; charset=utf-8"; r.AddHeader("Cache-Control", "no-store");
      if (codigo != 204) { var d = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(saida)); r.ContentLength64 = d.Length; r.OutputStream.Write(d, 0, d.Length); }
      r.Close();
    } catch { }
  }

  /* ---------- impressoras ---------- */
  static bool Virtual(string n) { n = n.ToLowerInvariant(); foreach (var x in new[] { "pdf", "xps", "onenote", "fax", "anydesk", "teamviewer" }) if (n.Contains(x)) return true; return false; }
  static List<string> Impressoras() { var l = new List<string>(); foreach (string n in PrinterSettings.InstalledPrinters) if (!Virtual(n)) l.Add(n); return l; }
  static string Config { get { return Path.Combine(pasta, "impressora.txt"); } }
  static void Guarda(string n) { try { File.WriteAllText(Config, n, Encoding.UTF8); } catch (Exception e) { Registra(e.Message); } }
  // ordem: a que o painel pediu, a escolhida no menu, uma de bobina conhecida, a padrao do Windows
  static string Escolhida(string pedida) {
    if (arquivoTeste != null) return "TESTE EM ARQUIVO";
    var l = Impressoras(); if (!string.IsNullOrEmpty(pedida) && l.Contains(pedida)) return pedida;
    try { if (File.Exists(Config)) { string g = File.ReadAllText(Config, Encoding.UTF8).Trim(); if (l.Contains(g)) return g; } } catch { }
    foreach (var m in new[] { "tm-t20", "tm-t", "tm-", "bematech", "elgin", "daruma", "pos-80", "pos80", "pos-58", "pos58", "thermal", "termica", "receipt" })
      foreach (var n in l) if (n.ToLowerInvariant().Contains(m)) return n;
    string p = new PrinterSettings().PrinterName; return l.Contains(p) ? p : null;
  }

  /* ---------- envio direto (RAW) pelo spooler do Windows ---------- */
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DOC { public string nome, saida, tipo; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "StartDocPrinterW")] static extern int StartDocPrinter(IntPtr h, int nivel, ref DOC d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int foi);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "GetPrinterDriverW")] static extern bool GetPrinterDriver(IntPtr h, string amb, int nivel, IntPtr p, int tam, out int precisa);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "GetPrinterW")] static extern bool GetPrinter(IntPtr h, int nivel, IntPtr p, int tam, out int precisa);

  static Exception Falha(string o) { return new Exception(o + " (erro " + Marshal.GetLastWin32Error() + ")"); }
  static int VersaoDriver(IntPtr h) {
    int n; GetPrinterDriver(h, null, 2, IntPtr.Zero, 0, out n); if (n <= 0) return 3; IntPtr p = Marshal.AllocHGlobal(n);
    try { return GetPrinterDriver(h, null, 2, p, n, out n) ? Marshal.ReadInt32(p) : 3; } finally { Marshal.FreeHGlobal(p); }
  }
  static bool Desligada(string nome) {
    if (arquivoTeste != null) return false; IntPtr h; if (!OpenPrinter(nome, out h, IntPtr.Zero)) return true;
    try { // PRINTER_INFO_2: 13 ponteiros, depois Attributes; Status vem 5 inteiros adiante
      int n; GetPrinter(h, 2, IntPtr.Zero, 0, out n); if (n <= 0) return false; IntPtr p = Marshal.AllocHGlobal(n);
      try { if (!GetPrinter(h, 2, p, n, out n)) return false; int b = 13 * IntPtr.Size; int atr = Marshal.ReadInt32(p, b), st = Marshal.ReadInt32(p, b + 20);
        return (atr & 0x400) != 0 || (st & (0x80 | 0x10 | 0x2 | 0x400000)) != 0; } // usar offline | offline, sem papel, erro, tampa aberta
      finally { Marshal.FreeHGlobal(p); }
    } finally { ClosePrinter(h); }
  }
  static void Imprime(string nome, byte[] dados) {
    if (nome == null) throw new Exception("Nenhuma impressora de bobina encontrada neste computador");
    if (arquivoTeste != null) { using (var f = new FileStream(arquivoTeste, FileMode.Append)) f.Write(dados, 0, dados.Length); return; }
    IntPtr h; if (!OpenPrinter(nome, out h, IntPtr.Zero)) throw Falha("Nao abriu a impressora " + nome);
    try {
      var d = new DOC { nome = "Comanda Lima Tech", saida = null, tipo = VersaoDriver(h) >= 4 ? "XPS_PASS" : "RAW" };
      if (StartDocPrinter(h, 1, ref d) == 0) throw Falha("A impressora nao aceitou a comanda");
      try {
        if (!StartPagePrinter(h)) throw Falha("A impressora nao iniciou a pagina");
        int foi; if (!WritePrinter(h, dados, dados.Length, out foi) || foi != dados.Length) throw Falha("A comanda nao foi inteira para a impressora");
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
  static void Registra(string t) { try { string f = Path.Combine(pasta, "erros.txt"); if (File.Exists(f) && new FileInfo(f).Length > 200000) File.Delete(f); File.AppendAllText(f, DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss") + " " + t + "\r\n"); } catch { } }
}
'@
  Add-Type -TypeDefinition $codigo -OutputAssembly $exe -OutputType WindowsApplication -ReferencedAssemblies System,System.Drawing,System.Windows.Forms,System.Web.Extensions
  if($env:LT_PASTA){ Write-Host '  Compilado para teste.'; exit 0 }
  $w=New-Object -ComObject WScript.Shell
  $s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Lima Tech Impressao.lnk')); $s.TargetPath=$exe; $s.WorkingDirectory=$pasta; $s.Save()
  # vigia: a cada 1 minuto abre o programa se ele tiver sido fechado (se ja estiver aberto, nao abre outro)
  & schtasks.exe /Create /F /TN 'Lima Tech Impressao' /SC MINUTE /MO 1 /TR ('"'+$exe+'"') | Out-Null
  if($LASTEXITCODE -ne 0){ Write-Host '  (aviso: nao consegui criar o vigia que reabre o programa sozinho)' }
  Start-Process $exe -WorkingDirectory $pasta
  $r=$null; foreach($i in 1..15){ Start-Sleep -Milliseconds 700; try{ $r=Invoke-RestMethod 'http://localhost:8799/status' -Headers @{Origin='https://meucardapiodigital.github.io'} -TimeoutSec 3; break }catch{} }
  if(-not $r){ throw 'O programa foi instalado, mas nao respondeu. Reinicie o computador e tente de novo.' }
  Write-Host '  PRONTO! O programa esta ligado e vai abrir sozinho com o Windows.'
  if($r.impressora){ Write-Host ('  Impressora: '+$r.impressora) } else { Write-Host '  ATENCAO: nenhuma impressora de bobina encontrada. Ligue e instale a impressora no Windows.' }
  Write-Host ''; Write-Host '  Agora volte ao painel: Impressora > Ativar neste computador.'
} catch { Write-Host ''; Write-Host ('  NAO DEU CERTO: '+$_.Exception.Message); exit 1 }
