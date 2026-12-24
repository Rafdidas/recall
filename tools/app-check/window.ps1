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
$t=[W]::Top([uint32]$procId); if($t.Count -eq 0){'NOWINDOW';exit}
$h=$t[0]
switch($op){
 'realf5'{[void][W]::SetForegroundWindow($h);Start-Sleep -m 300;if([W]::GetForegroundWindow() -eq $h){[W]::keybd_event(0x74,0x3F,0,[IntPtr]::Zero);[W]::keybd_event(0x74,0x3F,2,[IntPtr]::Zero);'sent'}else{'NOT-FOREGROUND'}}
 'info'{$r=New-Object W+R;[void][W]::GetWindowRect($h,[ref]$r);"count=$($t.Count) title=$([W]::T($h)) iconic=$([W]::IsIconic($h)) rect=$($r.l),$($r.t),$($r.r-$r.l),$($r.b-$r.t)"}
 'min'{[void][W]::ShowWindow($h,6)}
 'move'{[void][W]::SetWindowPos($h,[IntPtr]::Zero,$a,$b,$c,$d,0x14)}
 'close'{[void][W]::PostMessage($h,0x10,[IntPtr]::Zero,[IntPtr]::Zero)}
 'f5'{$k=[W]::Kids($h)|?{[W]::C($_) -match 'Chrome_WidgetWin|RenderWidgetHost'};foreach($x in $k){[void][W]::PostMessage($x,0x100,[IntPtr]0x74,[IntPtr]0x3F0001);[void][W]::PostMessage($x,0x101,[IntPtr]0x74,[IntPtr]0xC03F0001L)};"sent $(@($k).Count)"}
}
