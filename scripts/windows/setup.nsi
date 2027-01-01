; Per-user installation. The application owns only app/ and the installer metadata.
Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
ManifestDPIAware true
ManifestSupportedOS all
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\ThreadCells"
!define MARK "ThreadCells.Desktop.v1"
Name "ThreadCells ${APPVERSION} · $(PreviewName)"
SetFont "Segoe UI" 9
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\ThreadCells"
InstallDirRegKey HKCU "${ARP}" "InstallLocation"
BrandingText "ThreadCells"
ShowInstDetails nevershow
ShowUninstDetails nevershow
Var Mode
Var Staging
Var Previous
Var FinishText
Var PurgeBox
Var PurgeData
Var ConfirmedMode
Var StatePath
!insertmacro MUI_RESERVEFILE_LANGDLL
!define MUI_ICON "${APPICON}"
!define MUI_UNICON "${APPICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${WIZARDBANNER}"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH "AspectFitHeight"
!define MUI_TEXTCOLOR "172038"
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"
!insertmacro MUI_PAGE_WELCOME
!define MUI_DIRECTORYPAGE_TEXT_TOP "$(FolderText)"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "$(FinishTitle)"
!define MUI_FINISHPAGE_TEXT "$FinishText"
!define MUI_FINISHPAGE_TEXT_LARGE
!define MUI_FINISHPAGE_RUN "$INSTDIR\app\ThreadCells.exe"
!define MUI_FINISHPAGE_RUN_TEXT "$(OpenApp)"
!define MUI_PAGE_CUSTOMFUNCTION_PRE PrepareFinish
!insertmacro MUI_PAGE_FINISH
UninstPage custom un.DataPage un.DataConfirm
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Russian"

!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Japanese"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "strings.nsh"

!macro Fail code message
  MessageBox MB_OK|MB_ICONSTOP "$(${message})" /SD IDOK
  SetErrorLevel ${code}
  Abort
!macroend

; Store the language with this installation, including isolated portable copies.
; Older builds did not record it. Never trust an unrecognised language number.
!macro LoadLanguage
  StrCpy $LANGUAGE ${LANG_ENGLISH}
  ReadINIStr $0 "$INSTDIR\install.ini" "ThreadCells" "Owner"
  ReadINIStr $1 "$INSTDIR\install.ini" "ThreadCells" "Mode"
  ${If} $0 == "${MARK}"
  ${AndIf} $1 == $Mode
    ReadINIStr $0 "$INSTDIR\install.ini" "ThreadCells" "Language"
    ${If} $0 == ${LANG_RUSSIAN}
    ${OrIf} $0 == ${LANG_GERMAN}
    ${OrIf} $0 == ${LANG_SPANISH}
    ${OrIf} $0 == ${LANG_PORTUGUESEBR}
    ${OrIf} $0 == ${LANG_JAPANESE}
    ${OrIf} $0 == ${LANG_SIMPCHINESE}
      StrCpy $LANGUAGE $0
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

Function un.DataPage
  !insertmacro MUI_HEADER_TEXT "$(RemoveTitle)" "ThreadCells ${APPVERSION}"
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 42u "$(RemoveText)"
  Pop $0
  ${NSD_CreateCheckbox} 0 45u 100% 25u "$(EraseChoice)"
  Pop $PurgeBox
  ${NSD_CreateLabel} 0 74u 100% 42u "$(EraseInfo)"
  Pop $0
  ${NSD_CreateLabel} 0 117u 100% 22u "$StatePath"
  Pop $0
  nsDialogs::Show
FunctionEnd

Function un.DataConfirm
  ${NSD_GetState} $PurgeBox $PurgeData
  ${If} $PurgeData == ${BST_CHECKED}
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(EraseConfirm)$\r$\n$StatePath" IDYES confirmed
    StrCpy $PurgeData 0
    Abort
    confirmed:
  ${EndIf}
FunctionEnd

Function un.onInit
  StrCpy $PurgeData 0
  ReadINIStr $Mode "$INSTDIR\install.ini" "ThreadCells" "Mode"
  !insertmacro LoadLanguage
  StrCpy $ConfirmedMode $Mode
  StrCpy $StatePath "$LOCALAPPDATA\ThreadCells\State"
  ${If} $Mode == "portable"
    StrCpy $StatePath "$INSTDIR\ThreadCellsData"
  ${EndIf}
FunctionEnd

Function PrepareFinish
  StrCpy $FinishText "$(FinishInfo)"
  ${If} $Mode == "portable"
    StrCpy $FinishText "$(PortableInfo)"
  ${EndIf}
FunctionEnd

Function .onInit
  SetShellVarContext current
  SetRegView 64
  StrCpy $Mode "user"
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/PORTABLE" $1
  ${IfNot} ${Errors}
    StrCpy $Mode "portable"
  ${EndIf}
  !insertmacro LoadLanguage
  ${Unless} ${Silent}
    ; The native dropdown sorts in the user's locale. Number the choices
    ; to keep their order stable and English first on every Windows host.
    LangDLL::LangDialog "ThreadCells" "Choose the installation language." 7F \
      "1. English" ${LANG_ENGLISH} \
      "2. Русский" ${LANG_RUSSIAN} \
      "3. Deutsch" ${LANG_GERMAN} \
      "4. Español" ${LANG_SPANISH} \
      "5. Português (Brasil)" ${LANG_PORTUGUESEBR} \
      "6. 日本語" ${LANG_JAPANESE} \
      "7. 简体中文" ${LANG_SIMPCHINESE} 9 "Segoe UI"
    Pop $LANGUAGE
    ${If} $LANGUAGE == "cancel"
      Abort
    ${EndIf}
  ${EndUnless}
  ${IfNot} ${RunningX64}
    !insertmacro Fail 10 WindowsRequired
  ${EndIf}
FunctionEnd

Section "ThreadCells"
  SetShellVarContext current
  SetRegView 64
  ${If} $Mode == "user"
    ReadRegStr $0 HKCU "${ARP}" "InstallLocation"
    ${If} $0 != ""
    ${AndIf} $0 != $INSTDIR
      !insertmacro Fail 11 OriginalFolder
    ${EndIf}
  ${EndIf}
  StrCpy $Previous 0
  ${If} ${FileExists} "$INSTDIR\install.ini"
    ReadINIStr $0 "$INSTDIR\install.ini" "ThreadCells" "Owner"
    ReadINIStr $1 "$INSTDIR\install.ini" "ThreadCells" "Mode"
    ${If} $0 != "${MARK}"
    ${OrIf} $1 != $Mode
    ${OrIfNot} ${FileExists} "$INSTDIR\app\distribution.json"
      !insertmacro Fail 12 OtherInstall
    ${EndIf}
    ${If} $Mode == "portable"
    ${AndIfNot} ${FileExists} "$INSTDIR\portable.ini"
      !insertmacro Fail 12 MissingPortable
    ${EndIf}
    ${If} $Mode == "user"
    ${AndIf} ${FileExists} "$INSTDIR\portable.ini"
      !insertmacro Fail 12 UnexpectedPortable
    ${EndIf}
    StrCpy $Previous 1
  ${Else}
    ; Never overwrite another application's directory.
    FindFirst $0 $1 "$INSTDIR\*.*"
    ${DoWhile} $1 != ""
      ${If} $1 != "."
      ${AndIf} $1 != ".."
        ${If} $Mode != "portable"
        ${OrIf} $1 != "ThreadCellsData"
          FindClose $0
          !insertmacro Fail 13 NonemptyFolder
        ${EndIf}
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\app-previous\*.*"
    !insertmacro Fail 14 ExistingBackup
  ${EndIf}
  ClearErrors
  SetOutPath "$INSTDIR"
  GetTempFileName $Staging "$INSTDIR"
  ${If} ${Errors}
    !insertmacro Fail 15 NotWritable
  ${EndIf}
  Delete "$Staging"
  SetOutPath "$Staging"
  File /r "${APPDIR}\*"
  SetOutPath "$INSTDIR"
  ${If} ${Errors}
    RMDir /r "$Staging"
    !insertmacro Fail 16 DiskSpace
  ${EndIf}
  ${If} $Previous == 1
    ClearErrors
    ExecWait '"$INSTDIR\app\ThreadCells.exe" --stop --quiet' $1
    ${If} ${Errors}
    ${OrIf} $1 != 0
      RMDir /r "$Staging"
      !insertmacro Fail 17 StopBeforeUpdate
    ${EndIf}
    Rename "$INSTDIR\app" "$INSTDIR\app-previous"
    ${If} ${Errors}
      RMDir /r "$Staging"
      !insertmacro Fail 18 InUse
    ${EndIf}
  ${EndIf}
  ClearErrors
  Rename "$Staging" "$INSTDIR\app"
  ${If} ${Errors}
    ${If} $Previous == 1
      Rename "$INSTDIR\app-previous" "$INSTDIR\app"
    ${EndIf}
    RMDir /r "$Staging"
    !insertmacro Fail 19 Activation
  ${EndIf}
  ; Save the previous uninstaller until the replacement is complete.
  ${If} $Previous == 1
    Rename "$INSTDIR\Uninstall.exe" "$INSTDIR\app-previous\Uninstall.exe"
    ${If} ${Errors}
      RMDir /r "$INSTDIR\app"
      Rename "$INSTDIR\app-previous" "$INSTDIR\app"
      !insertmacro Fail 23 OldUninstaller
    ${EndIf}
  ${EndIf}
  ClearErrors
  ${If} $Previous == 0
    WriteINIStr "$INSTDIR\install.ini" "ThreadCells" "Owner" "${MARK}"
    WriteINIStr "$INSTDIR\install.ini" "ThreadCells" "Mode" "$Mode"
    ${If} $Mode == "portable"
      WriteINIStr "$INSTDIR\portable.ini" "ThreadCells" "Portable" "1"
    ${EndIf}
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ${IfNot} ${Errors}
    WriteINIStr "$INSTDIR\install.ini" "ThreadCells" "Language" "$LANGUAGE"
  ${EndIf}
  ${If} ${Errors}
    RMDir /r "$INSTDIR\app"
    Delete "$INSTDIR\Uninstall.exe"
    ${If} $Previous == 1
      Rename "$INSTDIR\app-previous\Uninstall.exe" "$INSTDIR\Uninstall.exe"
      Rename "$INSTDIR\app-previous" "$INSTDIR\app"
    ${Else}
      Delete "$INSTDIR\install.ini"
      Delete "$INSTDIR\portable.ini"
    ${EndIf}
    !insertmacro Fail 24 SaveFailure
  ${EndIf}
  ${If} $Previous == 1
    ClearErrors
    RMDir /r "$INSTDIR\app-previous"
    ${If} ${Errors}
      !insertmacro Fail 26 BusyBackup
    ${EndIf}
  ${EndIf}
  ${If} $Mode == "user"
    ClearErrors
    CreateDirectory "$SMPROGRAMS\ThreadCells"
    CreateShortcut "$SMPROGRAMS\ThreadCells\ThreadCells.lnk" "$INSTDIR\app\ThreadCells.exe"
    ${If} $Previous == 1
      Delete "$SMPROGRAMS\ThreadCells\Stop ThreadCells.lnk"
    ${EndIf}
    CreateShortcut "$DESKTOP\ThreadCells.lnk" "$INSTDIR\app\ThreadCells.exe"
    WriteRegStr HKCU "${ARP}" "DisplayName" "ThreadCells"
    WriteRegStr HKCU "${ARP}" "DisplayVersion" "${APPVERSION}"
    WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\app\ThreadCells.exe"
    WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${ARP}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${ARP}" "NoModify" 1
    WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
    ${If} ${Errors}
      !insertmacro Fail 25 ShortcutFailure
    ${EndIf}
  ${EndIf}
  SetErrorLevel 0
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ReadINIStr $0 "$INSTDIR\install.ini" "ThreadCells" "Owner"
  ReadINIStr $Mode "$INSTDIR\install.ini" "ThreadCells" "Mode"
  ${If} $0 != "${MARK}"
  ${OrIfNot} ${FileExists} "$INSTDIR\app\distribution.json"
    !insertmacro Fail 20 NotInstalled
  ${EndIf}
  ${If} $Mode == "portable"
  ${AndIfNot} ${FileExists} "$INSTDIR\portable.ini"
    !insertmacro Fail 20 RestorePortable
  ${EndIf}
  ${If} $Mode != "portable"
  ${AndIf} $Mode != "user"
    !insertmacro Fail 20 InvalidMode
  ${EndIf}
  ${If} $Mode == "user"
  ${AndIf} ${FileExists} "$INSTDIR\portable.ini"
    !insertmacro Fail 20 UnexpectedPortable
  ${EndIf}
  ${If} $Mode == "user"
    ReadRegStr $0 HKCU "${ARP}" "InstallLocation"
    ${If} $0 != $INSTDIR
      !insertmacro Fail 20 NotInstalled
    ${EndIf}
  ${EndIf}
  ClearErrors
  ${If} $PurgeData == ${BST_CHECKED}
    ${If} $ConfirmedMode != $Mode
      !insertmacro Fail 20 InvalidMode
    ${EndIf}
    ExecWait '"$INSTDIR\app\ThreadCells.exe" --stop --quiet --purge-desktop-data $ConfirmedMode' $1
    ${If} ${Errors}
    ${OrIf} $1 != 0
    ${OrIf} ${FileExists} "$StatePath"
      !insertmacro Fail 26 EraseFailed
    ${EndIf}
  ${Else}
    ExecWait '"$INSTDIR\app\ThreadCells.exe" --stop --quiet' $1
    ${If} ${Errors}
    ${OrIf} $1 != 0
      !insertmacro Fail 21 StopBeforeRemoval
    ${EndIf}
  ${EndIf}
  RMDir /r "$INSTDIR\app"
  ${If} ${Errors}
    !insertmacro Fail 22 RemovalBusy
  ${EndIf}
  ${If} $Mode == "user"
    ReadRegStr $0 HKCU "${ARP}" "InstallLocation"
    ${If} $0 == $INSTDIR
      ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ThreadCells"
      ${If} $1 == '"$INSTDIR\app\ThreadCells.exe" --autostart'
        DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ThreadCells"
      ${EndIf}
      DeleteRegKey HKCU "${ARP}"
      Delete "$SMPROGRAMS\ThreadCells\ThreadCells.lnk"
      Delete "$SMPROGRAMS\ThreadCells\Stop ThreadCells.lnk"
      RMDir "$SMPROGRAMS\ThreadCells"
      Delete "$DESKTOP\ThreadCells.lnk"
    ${EndIf}
  ${Else}
    Delete "$INSTDIR\portable.ini"
  ${EndIf}
  Delete "$INSTDIR\install.ini"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  SetErrorLevel 0
SectionEnd
