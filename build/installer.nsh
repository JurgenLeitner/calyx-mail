; Calyx NSIS customisation.
; The installer always shows the directory page so you can choose where to install.
; On first install, if a D: drive exists, propose D:\Programs\Calyx as the default.
!macro preInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  StrCmp $0 "" 0 +3
  IfFileExists "D:\*.*" 0 +2
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "D:\Programs\Calyx"
!macroend
