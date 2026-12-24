; Calyx NSIS customisation.
;  - The installer always shows the directory page so you can choose where to install.
;    On first install, if a D: drive exists, it proposes D:\Programs\Calyx.
;  - A "Shortcuts" page offers a desktop shortcut (Start menu shortcut is always created).
;    Silent updates keep whatever the user had before.

!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  Var CalyxDesktopCheckbox
  Var CalyxDesktopShortcut

  Function CalyxShortcutsPage
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 14u "Choose where Calyx should appear."
    Pop $0
    ${NSD_CreateCheckbox} 0 20u 100% 12u "Create a &desktop shortcut"
    Pop $CalyxDesktopCheckbox
    ${If} $CalyxDesktopShortcut == "1"
      ${NSD_Check} $CalyxDesktopCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 0 42u 100% 60u "A Start menu shortcut is always created.$\r$\n$\r$\nTo pin Calyx to the taskbar, start it, right-click its taskbar button and choose Pin to taskbar (Windows does not let installers do this).$\r$\n$\r$\nYou can add or remove shortcuts later in Calyx: Settings > Window && startup."
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function CalyxShortcutsLeave
    ${NSD_GetState} $CalyxDesktopCheckbox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $CalyxDesktopShortcut "1"
    ${Else}
      StrCpy $CalyxDesktopShortcut "0"
    ${EndIf}
  FunctionEnd
!endif

!macro preInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  StrCmp $0 "" 0 +3
  IfFileExists "D:\*.*" 0 +2
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "D:\Programs\Calyx"
  !ifndef BUILD_UNINSTALLER
    ; Fresh install: offer the desktop shortcut. Upgrade: keep the user's choice.
    StrCpy $CalyxDesktopShortcut "1"
    ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" CalyxInstalled
    ${If} $1 == "1"
      IfFileExists "$DESKTOP\${SHORTCUT_NAME}.lnk" +2 0
      StrCpy $CalyxDesktopShortcut "0"
    ${EndIf}
  !endif
!macroend

!macro customPageAfterChangeDir
  Page custom CalyxShortcutsPage CalyxShortcutsLeave
!macroend

!macro customInstall
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" CalyxInstalled "1"
  ${If} $CalyxDesktopShortcut == "1"
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  ${Else}
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${EndIf}
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
    DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" CalyxInstalled
    ; Entries written by the app (src/main/windows-entries.ts).
    DeleteRegKey HKCU "Software\Classes\*\shell\Calyx.Send"
    DeleteRegKey HKCU "Software\Classes\Calyx.Url.mailto"
    DeleteRegKey HKCU "Software\Calyx"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Calyx"
  ${EndIf}
!macroend
