; התקנה למשתמש הנוכחי, בלי הרשאות מנהל. נקרא מ-build.py עם VER, SRC, OUT
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include MUI2.nsh
!include FileFunc.nsh
Name "KAYAN 2027"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\KAYAN 2027"
InstallDirRegKey HKCU "Software\KAYAN2027" "dir"
RequestExecutionLevel user
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\KAYAN 2027.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Hebrew"
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=1037 "ProductName" "KAYAN 2027"
VIAddVersionKey /LANG=1037 "FileVersion" "${VER}"
VIAddVersionKey /LANG=1037 "CompanyName" "Kayan Engineering"
VIAddVersionKey /LANG=1037 "FileDescription" "KAYAN 2027"
VIAddVersionKey /LANG=1037 "LegalCopyright" ""
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\KAYAN2027"

!macro CLOSED
  ; קובץ של תוכנה פועלת אינו ניתן לכתיבה
  retry:
  IfFileExists "$INSTDIR\runtime\pythonw.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\runtime\pythonw.exe" a
  IfErrors 0 shut
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "התוכנה פתוחה. יש לשמור, לסגור אותה וללחוץ על 'נסה שוב'." /SD IDCANCEL IDRETRY retry
  SetErrorLevel 2
  Quit
  shut:
  FileClose $0
  free:
!macroend

Section
  !insertmacro CLOSED
  ; גרסה קודמת נמחקת כולה, כדי שלא יישארו קבצים ישנים. הפרויקטים וההגדרות אינם בתיקייה הזו
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$SMPROGRAMS\KAYAN 2027.lnk" "$INSTDIR\KAYAN 2027.exe"
  CreateShortCut "$DESKTOP\KAYAN 2027.lnk" "$INSTDIR\KAYAN 2027.exe"
  WriteRegStr HKCU "Software\KAYAN2027" "dir" "$INSTDIR"
  WriteRegStr HKCU "Software\Classes\.k27" "" "KAYAN2027.project"
  WriteRegStr HKCU "Software\Classes\KAYAN2027.project" "" "פרויקט KAYAN 2027"
  WriteRegStr HKCU "Software\Classes\KAYAN2027.project\DefaultIcon" "" "$INSTDIR\KAYAN 2027.exe,0"
  WriteRegStr HKCU "Software\Classes\KAYAN2027.project\shell\open\command" "" '"$INSTDIR\KAYAN 2027.exe" "%1"'
  WriteRegStr HKCU "${UN}" "DisplayName" "KAYAN 2027"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UN}" "Publisher" "Kayan Engineering"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\KAYAN 2027.exe"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UN}" "EstimatedSize" $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section Uninstall
  !insertmacro CLOSED
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\KAYAN 2027.exe"
  Delete "$INSTDIR\licenses.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\KAYAN 2027.lnk"
  Delete "$DESKTOP\KAYAN 2027.lnk"
  ReadRegStr $0 HKCU "Software\Classes\.k27" ""
  StrCmp $0 "KAYAN2027.project" 0 +2
  DeleteRegKey HKCU "Software\Classes\.k27"
  DeleteRegKey HKCU "Software\Classes\KAYAN2027.project"
  DeleteRegKey HKCU "${UN}"
  DeleteRegKey HKCU "Software\KAYAN2027"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
