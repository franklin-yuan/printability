Option Explicit
Dim shell, fs, folder, launcher, candidate, version, base, args
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
folder = fs.GetParentFolderName(WScript.ScriptFullName)
launcher = ""
args = ""
' Prefer the Windows launcher if available, then common Python installations.
For Each candidate In Array("%SystemRoot%\pyw.exe", "%LocalAppData%\Programs\Python\Launcher\pyw.exe")
  If fs.FileExists(shell.ExpandEnvironmentStrings(candidate)) Then
    launcher = shell.ExpandEnvironmentStrings(candidate)
    args = " -3"
    Exit For
  End If
Next
If launcher = "" Then
  For Each base In Array("%LocalAppData%\Programs\Python", "%ProgramFiles%")
    For version = 315 To 310 Step -1
      candidate = shell.ExpandEnvironmentStrings(base) & "\Python" & version & "\pythonw.exe"
      If fs.FileExists(candidate) Then
        launcher = candidate
        Exit For
      End If
    Next
    If launcher <> "" Then Exit For
  Next
End If
If launcher = "" Then
  For Each candidate In Array("%UserProfile%\miniconda3\pythonw.exe", "%UserProfile%\anaconda3\pythonw.exe")
    If fs.FileExists(shell.ExpandEnvironmentStrings(candidate)) Then
      launcher = shell.ExpandEnvironmentStrings(candidate)
      Exit For
    End If
  Next
End If
If launcher <> "" Then
  shell.Run Chr(34) & launcher & Chr(34) & args & " " & Chr(34) & folder & "\Printability.pyw" & Chr(34), 1, False
Else
  MsgBox "Open Printability.pyw with Python 3 (including Tkinter), or run python printy_helper.py from the helper folder.", 48, "Printability"
End If
