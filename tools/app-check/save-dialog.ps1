param($op,$procId,$a=0,$b=0,$c=0,$d=0)
Add-Type @"
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class W{public delegate bool P(IntPtr h,IntPtr l);
[DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);
[DllImport("user32.dll")]public static extern bool EnumChildWindows(IntPtr h,P p,IntPtr l);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);
[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr z,int x,int y,int w,int t,uint f);
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]public static extern void keybd_event(byte k,byte s,uint f,IntPtr e);
public struct R{public int l,t,r,b;}
[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);
public static string T(IntPtr h){var s=new StringBuilder(200);GetWindowText(h,s,200);return s.ToString();}
public static string C(IntPtr h){var s=new StringBuilder(200);GetClassName(h,s,200);return s.ToString();}
public static List<IntPtr> Top(uint pid){var o=new List<IntPtr>();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&T(h).StartsWith("Recall"))o.Add(h);return true;},IntPtr.Zero);return o;}
public static List<IntPtr> Kids(IntPtr t){var o=new List<IntPtr>();EnumChildWindows(t,(h,l)=>{o.Add(h);return true;},IntPtr.Zero);return o;}
}
"@
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;public class S{[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,string l);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,StringBuilder l);[DllImport("user32.dll")]public static extern int GetDlgCtrlID(IntPtr h);}
"@
$script:o=New-Object 'System.Collections.Generic.List[IntPtr]'
[void][W]::EnumWindows({param($h,$l) $p=0;[void][W]::GetWindowThreadProcessId($h,[ref]$p);if($p -eq $procId -and [W]::IsWindowVisible($h) -and [W]::C($h) -eq '#32770'){$script:o.Add($h)};$true},[IntPtr]::Zero)
if($o.Count -eq 0){'창 없음';exit}
$h=$o[0]
switch($op){
 'info'{foreach($x in $o){"창: $([W]::T($x))";foreach($k in [W]::Kids($x)){$c=[W]::C($k);if($c -in 'Edit','Button','Static'){$s=New-Object Text.StringBuilder 400;[void][S]::SendMessage($k,0xD,[IntPtr]400,$s);if($s.Length){"  $c $([S]::GetDlgCtrlID($k)) $s"}}}}}
 'cancel'{[void][W]::PostMessage($h,0x111,[IntPtr]2,[IntPtr]::Zero);'cancel'}
 'save'{$e=[W]::Kids($h)|?{[W]::C($_) -eq 'Edit' -and [S]::GetDlgCtrlID($_) -eq 1001}|select -First 1;[void][W]::PostMessage($e,0xB1,[IntPtr]::Zero,[IntPtr](-1));foreach($ch in ([string]$a).ToCharArray()){[void][W]::PostMessage($e,0x102,[IntPtr][int]$ch,[IntPtr]1)};Start-Sleep -m 500;[void][W]::PostMessage($h,0x111,[IntPtr]1,[IntPtr]::Zero);"save $e"}
 'yes'{$b=[W]::Kids($h)|?{[W]::C($_) -eq 'Button'}|select -First 1;[void][W]::PostMessage($b,0xF5,[IntPtr]::Zero,[IntPtr]::Zero);'yes'}
}
