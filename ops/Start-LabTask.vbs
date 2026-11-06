Option Explicit
Dim fs, shell, exe, script, extra, command
If WScript.Arguments.Count <> 2 Then WScript.Quit 2
Set fs = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
exe = WScript.Arguments(0)
script = WScript.Arguments(1)
Select Case LCase(script)
    Case "monitor-lab.ps1"
        extra = ""
    Case "invoke-labdelivery.ps1"
        extra = " -Watch"
    Case Else
        WScript.Quit 2
End Select
script = fs.BuildPath(fs.GetParentFolderName(WScript.ScriptFullName), script)
command = Chr(34) & exe & Chr(34) & " -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File " & Chr(34) & script & Chr(34) & extra
WScript.Quit shell.Run(command, 0, True)
