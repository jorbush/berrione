/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ScanPhase, SourceKind } from '../types/ipc';

export type Locale = 'en' | 'es' | 'ca';

export const SUPPORTED_LOCALES: ReadonlyArray<{
  code: Locale;
  label: string;
  nativeName: string;
}> = [
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'es', label: 'ES', nativeName: 'Español' },
  { code: 'ca', label: 'CA', nativeName: 'Català' },
];

const STORAGE_KEY = 'berrione.locale';

export const translations = {
  en: {
    // Sidebar
    'sidebar.computerFolders': 'Computer folders',
    'sidebar.enterFolderPath': 'Enter folder path',
    'sidebar.browseFolder': 'Browse folder',
    'sidebar.add': 'Add',
    'sidebar.noFolders': 'No folders added',
    'sidebar.removeFolder': 'Remove {path}',
    'sidebar.usbDrives': 'USB & external drives',
    'sidebar.refreshDrives': 'Refresh connected drives',
    'sidebar.noUsbDrives': 'Plug in a drive and refresh',
    'sidebar.free': '{size} free',
    'sidebar.internalDisks': 'Internal disks ({count})',
    'sidebar.googleDrive': 'Google Drive',
    'sidebar.includeGdrive': 'Include Google Drive',
    'sidebar.connected': 'Connected',
    'sidebar.sha256Metadata': 'sha256 metadata',
    'sidebar.disconnect': 'Disconnect',
    'sidebar.gdriveHint': 'Match cloud copies using Drive checksums with no file downloads',
    'sidebar.connectGdrive': 'Connect Google Drive',
    'sidebar.settings': 'Settings',

    // Top scan controls
    'controls.scan': 'Scan for duplicates',
    'controls.cancel': 'Cancel scan',
    'controls.options': 'Scan options',
    'controls.scanShortcut': 'Scan',
    'controls.filesCount': '{count} files',
    'controls.minSize': 'Minimum file size',
    'controls.minSize1B': '1 byte (skip empty files)',
    'controls.excludeGlobs': 'Exclude globs',
    'controls.includeHidden': 'Include hidden dotfiles',

    // Phases
    'phase.discovering': 'Discovering files',
    'phase.grouping_by_size': 'Grouping by file size',
    'phase.partial_hashing': 'Partial BLAKE3 check',
    'phase.full_hashing': 'Verifying cryptographic digests',
    'phase.completed': 'Scan complete',
    'phase.cancelled': 'Scan cancelled',

    // Sources
    'source.local': 'Computer',
    'source.usb': 'USB · {name}',
    'source.google_drive': 'Google Drive',
    'source.usbPlural': 'USB drives',

    // Empty state
    'empty.eyebrow': 'Multi-stage byte verification',
    'empty.title': 'Audit exact duplicates across computer, USB, and Drive',
    'empty.body':
      'Select folders, removable volumes, or a connected Google Drive account on the left. Berrione eliminates unique sizes first, verifies local copies with streaming BLAKE3, and matches Google Drive files via native SHA-256 metadata without downloading them.',
    'empty.cta': 'Scan selected sources',
    'empty.pipeline': 'Verification pipeline',
    'empty.zeroDownload': 'Zero cloud download',
    'empty.foldersOne': '{count} folder',
    'empty.foldersMany': '{count} folders',
    'empty.volumesOne': '{count} volume',
    'empty.volumesMany': '{count} volumes',
    'empty.notIncluded': 'not included',
    'empty.stage1': 'Exact byte size filter',
    'empty.stage2': 'Partial BLAKE3 (8 KB)',
    'empty.stage3': 'Full digest & Drive match',

    // Ledger & results
    'ledger.aria': 'Storage reclaim summary',
    'ledger.reclaimable': 'Reclaimable space',
    'ledger.ofScanned': '{pct}% of {total} scanned',
    'ledger.filesScanned': 'Files scanned',
    'ledger.duplicateGroups': 'Duplicate groups',
    'ledger.selected': 'Selected',
    'ledger.noRedundant': 'No redundant bytes across selected sources',
    'ledger.completedIn': 'Completed in {ms} ms',

    // Filters & actions
    'filter.aria': 'Filter duplicate groups',
    'filter.all': 'All',
    'filter.cross_source': 'Cross-source',
    'filter.local': 'Computer',
    'filter.usb': 'USB',
    'filter.google_drive': 'Google Drive',
    'strategy.aria': 'Smart selection rule',
    'strategy.prefer_local_over_all': 'Keep computer copy',
    'strategy.prefer_local_over_usb': 'Prefer computer over USB',
    'strategy.prefer_local_over_drive': 'Prefer computer over Drive',
    'strategy.keep_newest': 'Keep newest modified',
    'strategy.keep_oldest': 'Keep oldest modified',
    'strategy.keep_shortest_path': 'Keep shortest path',
    'action.smartSelect': 'Smart select',
    'action.clear': 'Clear',
    'action.cleanSelected': 'Clean selected ({count})',
    'action.dismiss': 'Dismiss',

    // Duplicate groups
    'group.copies': '{count} copies · {size}',
    'group.crossSource': 'Cross-source',
    'group.reclaimable': '{size} reclaimable',
    'group.noneFoundTitle': 'No exact duplicates found',
    'group.noneFoundBody': 'Every file across your selected sources is unique',
    'group.noFilterMatchTitle': 'No groups match this filter',
    'group.noFilterMatchBody': 'Switch the source filter above to view other groups',
    'group.selectFileAria': 'Select {path}',
    'group.unsafeBannerOne':
      'All copies are selected in {count} group. Last-copy protection will require confirmation before deleting.',
    'group.unsafeBannerMany':
      'All copies are selected in {count} groups. Last-copy protection will require confirmation before deleting.',

    // Inspector
    'inspector.emptyTitle': 'Select a file to inspect',
    'inspector.emptyBody': 'Full path, modified timestamp, and cryptographic digest appear here',
    'inspector.status': 'Status',
    'inspector.markedCleanup': 'Marked for cleanup',
    'inspector.preserved': 'Preserved copy',
    'inspector.fullPath': 'Full path',
    'inspector.exactSize': 'Exact size',
    'inspector.groupCopies': 'Group copies',
    'inspector.filesCount': '{count} files',
    'inspector.lastModified': 'Last modified',
    'inspector.verifiedDigest': 'Verified digest',
    'inspector.reveal': 'Reveal in file manager',
    'inspector.unknown': 'Unknown',

    // Delete modal
    'deleteModal.title': 'Confirm duplicate cleanup',
    'deleteModal.closeAria': 'Close modal',
    'deleteModal.filesToClean': 'Files to clean',
    'deleteModal.spaceToReclaim': 'Space to reclaim',
    'deleteModal.actionLegend': 'Cleanup action',
    'deleteModal.trashTitle': 'Move to trash',
    'deleteModal.trashDesc':
      'Moves local and USB copies to OS trash, and Drive copies to Google Drive trash',
    'deleteModal.permanentTitle': 'Delete permanently',
    'deleteModal.permanentDesc': 'Removes files immediately without trash recovery',
    'deleteModal.guardrailTitle': 'Last-copy protection active',
    'deleteModal.guardrailBodyOne':
      'Every copy is selected in {count} group. Leaving zero copies can result in permanent data loss.',
    'deleteModal.guardrailBodyMany':
      'Every copy is selected in {count} groups. Leaving zero copies can result in permanent data loss.',
    'deleteModal.guardrailConfirm': 'Allow deleting all copies in selected groups',
    'deleteModal.permanentWarn': 'Permanent deletion bypasses trash and cannot be undone',
    'deleteModal.cancel': 'Cancel',
    'deleteModal.resultTrash': 'Moved to trash: {count} files ({size} reclaimed)',
    'deleteModal.resultPermanent': 'Permanently deleted: {count} files ({size} reclaimed)',
    'deleteModal.resultFailed': ' · {count} failed',

    // Drive modal
    'driveModal.title': 'Connect Google Drive',
    'driveModal.body':
      'Sign in through your default browser using OAuth 2.0 PKCE. Refresh tokens are stored in your operating system keychain.',
    'driveModal.clientIdLabel': 'Google Cloud OAuth Desktop Client ID',
    'driveModal.envDetected': '(found in environment)',
    'driveModal.clientIdPlaceholderEnv': 'Leave blank to use BERRIONE_GDRIVE_CLIENT_ID',
    'driveModal.clientIdPlaceholder': 'Client ID',
    'driveModal.secretLabel': 'Client secret (optional)',
    'driveModal.secretPlaceholder': 'Optional',
    'driveModal.submit': 'Sign in with Google',

    // Settings modal
    'settings.title': 'Settings',
    'settings.appearance': 'Appearance',
    'settings.appearanceHint': 'Choose how Berrione looks on this device',
    'settings.themeDark': 'Dark',
    'settings.themeLight': 'Light',
    'settings.themeSystem': 'System',
    'settings.language': 'Language',
    'settings.languageHint': 'Interface language for labels, dates, and dialogs',
    'settings.done': 'Done',
  },

  es: {
    // Sidebar
    'sidebar.computerFolders': 'Carpetas del equipo',
    'sidebar.enterFolderPath': 'Introducir ruta de carpeta',
    'sidebar.browseFolder': 'Elegir carpeta',
    'sidebar.add': 'Añadir',
    'sidebar.noFolders': 'Sin carpetas añadidas',
    'sidebar.removeFolder': 'Quitar {path}',
    'sidebar.usbDrives': 'Unidades USB y externas',
    'sidebar.refreshDrives': 'Actualizar unidades conectadas',
    'sidebar.noUsbDrives': 'Conecta una unidad y actualiza',
    'sidebar.free': '{size} libres',
    'sidebar.internalDisks': 'Discos internos ({count})',
    'sidebar.googleDrive': 'Google Drive',
    'sidebar.includeGdrive': 'Incluir Google Drive',
    'sidebar.connected': 'Conectado',
    'sidebar.sha256Metadata': 'metadatos sha256',
    'sidebar.disconnect': 'Desconectar',
    'sidebar.gdriveHint':
      'Compara copias en la nube con sumas de verificación sin descargar archivos',
    'sidebar.connectGdrive': 'Conectar Google Drive',
    'sidebar.settings': 'Ajustes',

    // Top scan controls
    'controls.scan': 'Buscar duplicados',
    'controls.cancel': 'Cancelar análisis',
    'controls.options': 'Opciones de análisis',
    'controls.scanShortcut': 'Analizar',
    'controls.filesCount': '{count} archivos',
    'controls.minSize': 'Tamaño mínimo de archivo',
    'controls.minSize1B': '1 byte (omitir archivos vacíos)',
    'controls.excludeGlobs': 'Patrones excluidos',
    'controls.includeHidden': 'Incluir archivos ocultos',

    // Phases
    'phase.discovering': 'Descubriendo archivos',
    'phase.grouping_by_size': 'Agrupando por tamaño',
    'phase.partial_hashing': 'Comprobación parcial BLAKE3',
    'phase.full_hashing': 'Verificando resúmenes criptográficos',
    'phase.completed': 'Análisis completado',
    'phase.cancelled': 'Análisis cancelado',

    // Sources
    'source.local': 'Equipo',
    'source.usb': 'USB · {name}',
    'source.google_drive': 'Google Drive',
    'source.usbPlural': 'Unidades USB',

    // Empty state
    'empty.eyebrow': 'Verificación exacta en varias etapas',
    'empty.title': 'Audita duplicados exactos entre equipo, USB y Drive',
    'empty.body':
      'Selecciona carpetas, volúmenes extraíbles o una cuenta conectada de Google Drive a la izquierda. Berrione descarta tamaños únicos primero, verifica copias locales con BLAKE3 y compara archivos de Google Drive mediante metadatos SHA-256 sin descargarlos.',
    'empty.cta': 'Analizar orígenes seleccionados',
    'empty.pipeline': 'Flujo de verificación',
    'empty.zeroDownload': 'Sin descargas en la nube',
    'empty.foldersOne': '{count} carpeta',
    'empty.foldersMany': '{count} carpetas',
    'empty.volumesOne': '{count} volumen',
    'empty.volumesMany': '{count} volúmenes',
    'empty.notIncluded': 'no incluido',
    'empty.stage1': 'Filtro por tamaño exacto',
    'empty.stage2': 'BLAKE3 parcial (8 KB)',
    'empty.stage3': 'Resumen completo y Drive',

    // Ledger & results
    'ledger.aria': 'Resumen de espacio recuperable',
    'ledger.reclaimable': 'Espacio recuperable',
    'ledger.ofScanned': '{pct}% de {total} analizados',
    'ledger.filesScanned': 'Archivos analizados',
    'ledger.duplicateGroups': 'Grupos duplicados',
    'ledger.selected': 'Seleccionados',
    'ledger.noRedundant': 'No hay bytes redundantes en los orígenes seleccionados',
    'ledger.completedIn': 'Completado en {ms} ms',

    // Filters & actions
    'filter.aria': 'Filtrar grupos duplicados',
    'filter.all': 'Todos',
    'filter.cross_source': 'Entre orígenes',
    'filter.local': 'Equipo',
    'filter.usb': 'USB',
    'filter.google_drive': 'Google Drive',
    'strategy.aria': 'Regla de selección inteligente',
    'strategy.prefer_local_over_all': 'Conservar copia del equipo',
    'strategy.prefer_local_over_usb': 'Preferir equipo frente a USB',
    'strategy.prefer_local_over_drive': 'Preferir equipo frente a Drive',
    'strategy.keep_newest': 'Conservar más reciente',
    'strategy.keep_oldest': 'Conservar más antiguo',
    'strategy.keep_shortest_path': 'Conservar ruta más corta',
    'action.smartSelect': 'Selección inteligente',
    'action.clear': 'Limpiar',
    'action.cleanSelected': 'Limpiar selección ({count})',
    'action.dismiss': 'Cerrar',

    // Duplicate groups
    'group.copies': '{count} copias · {size}',
    'group.crossSource': 'Entre orígenes',
    'group.reclaimable': '{size} recuperables',
    'group.noneFoundTitle': 'No se encontraron duplicados exactos',
    'group.noneFoundBody': 'Todos los archivos en los orígenes seleccionados son únicos',
    'group.noFilterMatchTitle': 'Ningún grupo coincide con este filtro',
    'group.noFilterMatchBody': 'Cambia el filtro de origen superior para ver otros grupos',
    'group.selectFileAria': 'Seleccionar {path}',
    'group.unsafeBannerOne':
      'Todas las copias están seleccionadas en {count} grupo. La protección de última copia pedirá confirmación antes de eliminar.',
    'group.unsafeBannerMany':
      'Todas las copias están seleccionadas en {count} grupos. La protección de última copia pedirá confirmación antes de eliminar.',

    // Inspector
    'inspector.emptyTitle': 'Selecciona un archivo para inspeccionar',
    'inspector.emptyBody': 'Aquí verás la ruta completa, fecha de modificación y resumen criptográfico',
    'inspector.status': 'Estado',
    'inspector.markedCleanup': 'Marcado para limpieza',
    'inspector.preserved': 'Copia conservada',
    'inspector.fullPath': 'Ruta completa',
    'inspector.exactSize': 'Tamaño exacto',
    'inspector.groupCopies': 'Copias del grupo',
    'inspector.filesCount': '{count} archivos',
    'inspector.lastModified': 'Última modificación',
    'inspector.verifiedDigest': 'Resumen verificado',
    'inspector.reveal': 'Mostrar en el explorador',
    'inspector.unknown': 'Desconocido',

    // Delete modal
    'deleteModal.title': 'Confirmar limpieza de duplicados',
    'deleteModal.closeAria': 'Cerrar ventana',
    'deleteModal.filesToClean': 'Archivos a limpiar',
    'deleteModal.spaceToReclaim': 'Espacio a recuperar',
    'deleteModal.actionLegend': 'Acción de limpieza',
    'deleteModal.trashTitle': 'Mover a la papelera',
    'deleteModal.trashDesc':
      'Mueve archivos locales y USB a la papelera del sistema, y los de Drive a la papelera de Google Drive',
    'deleteModal.permanentTitle': 'Eliminar permanentemente',
    'deleteModal.permanentDesc': 'Elimina los archivos al instante sin pasar por la papelera',
    'deleteModal.guardrailTitle': 'Protección de última copia activa',
    'deleteModal.guardrailBodyOne':
      'Has seleccionado todas las copias en {count} grupo. Dejar cero copias puede provocar pérdida permanente de datos.',
    'deleteModal.guardrailBodyMany':
      'Has seleccionado todas las copias en {count} grupos. Dejar cero copias puede provocar pérdida permanente de datos.',
    'deleteModal.guardrailConfirm': 'Permitir eliminar todas las copias en los grupos seleccionados',
    'deleteModal.permanentWarn': 'La eliminación permanente omite la papelera y no se puede deshacer',
    'deleteModal.cancel': 'Cancelar',
    'deleteModal.resultTrash': 'Movidos a la papelera: {count} archivos ({size} recuperados)',
    'deleteModal.resultPermanent': 'Eliminados permanentemente: {count} archivos ({size} recuperados)',
    'deleteModal.resultFailed': ' · {count} con error',

    // Drive modal
    'driveModal.title': 'Conectar Google Drive',
    'driveModal.body':
      'Inicia sesión en tu navegador predeterminado con OAuth 2.0 PKCE. Los tokens de actualización se guardan en el llavero del sistema operativo.',
    'driveModal.clientIdLabel': 'ID de cliente de escritorio OAuth de Google Cloud',
    'driveModal.envDetected': '(detectado en el entorno)',
    'driveModal.clientIdPlaceholderEnv': 'Déjalo vacío para usar BERRIONE_GDRIVE_CLIENT_ID',
    'driveModal.clientIdPlaceholder': 'ID de cliente',
    'driveModal.secretLabel': 'Secreto de cliente (opcional)',
    'driveModal.secretPlaceholder': 'Opcional',
    'driveModal.submit': 'Iniciar sesión con Google',

    // Settings modal
    'settings.title': 'Ajustes',
    'settings.appearance': 'Apariencia',
    'settings.appearanceHint': 'Elige cómo se muestra Berrione en este dispositivo',
    'settings.themeDark': 'Oscuro',
    'settings.themeLight': 'Claro',
    'settings.themeSystem': 'Sistema',
    'settings.language': 'Idioma',
    'settings.languageHint': 'Idioma de la interfaz para etiquetas, fechas y diálogos',
    'settings.done': 'Listo',
  },

  ca: {
    // Sidebar
    'sidebar.computerFolders': "Carpetes de l'ordinador",
    'sidebar.enterFolderPath': 'Introduir ruta de carpeta',
    'sidebar.browseFolder': 'Triar carpeta',
    'sidebar.add': 'Afegir',
    'sidebar.noFolders': 'Cap carpeta afegida',
    'sidebar.removeFolder': 'Treure {path}',
    'sidebar.usbDrives': 'Unitats USB i externes',
    'sidebar.refreshDrives': 'Actualitzar unitats connectades',
    'sidebar.noUsbDrives': 'Connecta una unitat i actualitza',
    'sidebar.free': '{size} lliures',
    'sidebar.internalDisks': 'Discs interns ({count})',
    'sidebar.googleDrive': 'Google Drive',
    'sidebar.includeGdrive': 'Incloure Google Drive',
    'sidebar.connected': 'Connectat',
    'sidebar.sha256Metadata': 'metadades sha256',
    'sidebar.disconnect': 'Desconnectar',
    'sidebar.gdriveHint':
      'Compara còpies al núvol amb sumes de verificació sense baixar fitxers',
    'sidebar.connectGdrive': 'Connectar Google Drive',
    'sidebar.settings': 'Configuració',

    // Top scan controls
    'controls.scan': 'Cercar duplicats',
    'controls.cancel': "Cancel·lar l'anàlisi",
    'controls.options': "Opcions d'anàlisi",
    'controls.scanShortcut': 'Analitzar',
    'controls.filesCount': '{count} fitxers',
    'controls.minSize': 'Mida mínima de fitxer',
    'controls.minSize1B': '1 byte (ometre fitxers buits)',
    'controls.excludeGlobs': 'Patrons exclosos',
    'controls.includeHidden': 'Incloure fitxers ocults',

    // Phases
    'phase.discovering': 'Descobrint fitxers',
    'phase.grouping_by_size': 'Agrupant per mida',
    'phase.partial_hashing': 'Comprovació parcial BLAKE3',
    'phase.full_hashing': 'Verificant resums criptogràfics',
    'phase.completed': 'Anàlisi completada',
    'phase.cancelled': 'Anàlisi cancel·lada',

    // Sources
    'source.local': 'Ordinador',
    'source.usb': 'USB · {name}',
    'source.google_drive': 'Google Drive',
    'source.usbPlural': 'Unitats USB',

    // Empty state
    'empty.eyebrow': 'Verificació exacta en diverses etapes',
    'empty.title': 'Audita duplicats exactes entre ordinador, USB i Drive',
    'empty.body':
      "Selecciona carpetes, volums extraïbles o un compte connectat de Google Drive a l'esquerra. Berrione descarta primer les mides úniques, verifica les còpies locals amb BLAKE3 i compara els fitxers de Google Drive mitjançant metadades SHA-256 sense baixar-los.",
    'empty.cta': 'Analitzar orígens seleccionats',
    'empty.pipeline': 'Flux de verificació',
    'empty.zeroDownload': 'Sense baixades del núvol',
    'empty.foldersOne': '{count} carpeta',
    'empty.foldersMany': '{count} carpetes',
    'empty.volumesOne': '{count} volum',
    'empty.volumesMany': '{count} volums',
    'empty.notIncluded': 'no inclòs',
    'empty.stage1': 'Filtre per mida exacta',
    'empty.stage2': 'BLAKE3 parcial (8 KB)',
    'empty.stage3': 'Resum complet i Drive',

    // Ledger & results
    'ledger.aria': "Resum d'espai recuperable",
    'ledger.reclaimable': 'Espai recuperable',
    'ledger.ofScanned': '{pct}% de {total} analitzats',
    'ledger.filesScanned': 'Fitxers analitzats',
    'ledger.duplicateGroups': 'Grups duplicats',
    'ledger.selected': 'Seleccionats',
    'ledger.noRedundant': 'Cap byte redundant als orígens seleccionats',
    'ledger.completedIn': 'Completat en {ms} ms',

    // Filters & actions
    'filter.aria': 'Filtrar grups duplicats',
    'filter.all': 'Tots',
    'filter.cross_source': 'Entre orígens',
    'filter.local': 'Ordinador',
    'filter.usb': 'USB',
    'filter.google_drive': 'Google Drive',
    'strategy.aria': 'Regla de selecció intel·ligent',
    'strategy.prefer_local_over_all': "Conservar còpia de l'ordinador",
    'strategy.prefer_local_over_usb': 'Preferir ordinador sobre USB',
    'strategy.prefer_local_over_drive': 'Preferir ordinador sobre Drive',
    'strategy.keep_newest': 'Conservar el més recent',
    'strategy.keep_oldest': 'Conservar el més antic',
    'strategy.keep_shortest_path': 'Conservar la ruta més curta',
    'action.smartSelect': 'Selecció intel·ligent',
    'action.clear': 'Netejar',
    'action.cleanSelected': 'Netejar selecció ({count})',
    'action.dismiss': 'Tancar',

    // Duplicate groups
    'group.copies': '{count} còpies · {size}',
    'group.crossSource': 'Entre orígens',
    'group.reclaimable': '{size} recuperables',
    'group.noneFoundTitle': "No s'han trobat duplicats exactes",
    'group.noneFoundBody': 'Tots els fitxers dels orígens seleccionats són únics',
    'group.noFilterMatchTitle': 'Cap grup coincideix amb aquest filtre',
    'group.noFilterMatchBody': "Canvia el filtre d'origen superior per veure altres grups",
    'group.selectFileAria': 'Seleccionar {path}',
    'group.unsafeBannerOne':
      "Totes les còpies estan seleccionades en {count} grup. La protecció d'última còpia demanarà confirmació abans d'eliminar.",
    'group.unsafeBannerMany':
      "Totes les còpies estan seleccionades en {count} grups. La protecció d'última còpia demanarà confirmació abans d'eliminar.",

    // Inspector
    'inspector.emptyTitle': 'Selecciona un fitxer per inspeccionar',
    'inspector.emptyBody': 'Aquí apareixen la ruta completa, la data de modificació i el resum criptogràfic',
    'inspector.status': 'Estat',
    'inspector.markedCleanup': 'Marcat per netejar',
    'inspector.preserved': 'Còpia conservada',
    'inspector.fullPath': 'Ruta completa',
    'inspector.exactSize': 'Mida exacta',
    'inspector.groupCopies': 'Còpies del grup',
    'inspector.filesCount': '{count} fitxers',
    'inspector.lastModified': 'Última modificació',
    'inspector.verifiedDigest': 'Resum verificat',
    'inspector.reveal': "Mostrar a l'explorador",
    'inspector.unknown': 'Desconegut',

    // Delete modal
    'deleteModal.title': 'Confirmar neteja de duplicats',
    'deleteModal.closeAria': 'Tancar finestra',
    'deleteModal.filesToClean': 'Fitxers a netejar',
    'deleteModal.spaceToReclaim': 'Espai a recuperar',
    'deleteModal.actionLegend': 'Acció de neteja',
    'deleteModal.trashTitle': 'Moure a la paperera',
    'deleteModal.trashDesc':
      'Mou les còpies locals i USB a la paperera del sistema, i les de Drive a la paperera de Google Drive',
    'deleteModal.permanentTitle': 'Eliminar permanentment',
    'deleteModal.permanentDesc': 'Elimina els fitxers immediatament sense recuperació a la paperera',
    'deleteModal.guardrailTitle': "Protecció d'última còpia activa",
    'deleteModal.guardrailBodyOne':
      'Has seleccionat totes les còpies en {count} grup. Deixar zero còpies pot provocar pèrdua permanent de dades.',
    'deleteModal.guardrailBodyMany':
      'Has seleccionat totes les còpies en {count} grups. Deixar zero còpies pot provocar pèrdua permanent de dades.',
    'deleteModal.guardrailConfirm': 'Permetre eliminar totes les còpies als grups seleccionats',
    'deleteModal.permanentWarn': "L'eliminació permanent omet la paperera i no es pot desfer",
    'deleteModal.cancel': 'Cancel·lar',
    'deleteModal.resultTrash': 'Moguts a la paperera: {count} fitxers ({size} recuperats)',
    'deleteModal.resultPermanent': 'Eliminats permanentment: {count} fitxers ({size} recuperats)',
    'deleteModal.resultFailed': ' · {count} amb error',

    // Drive modal
    'driveModal.title': 'Connectar Google Drive',
    'driveModal.body':
      "Inicia sessió al navegador predeterminat amb OAuth 2.0 PKCE. Els testimonis d'actualització es guarden al clauer del sistema operatiu.",
    'driveModal.clientIdLabel': "ID de client d'escriptori OAuth de Google Cloud",
    'driveModal.envDetected': "(trobat a l'entorn)",
    'driveModal.clientIdPlaceholderEnv': 'Deixa-ho en blanc per usar BERRIONE_GDRIVE_CLIENT_ID',
    'driveModal.clientIdPlaceholder': 'ID de client',
    'driveModal.secretLabel': 'Secret de client (opcional)',
    'driveModal.secretPlaceholder': 'Opcional',
    'driveModal.submit': 'Iniciar sessió amb Google',

    // Settings modal
    'settings.title': 'Configuració',
    'settings.appearance': 'Aparença',
    'settings.appearanceHint': 'Tria com es mostra Berrione en aquest dispositiu',
    'settings.themeDark': 'Fosc',
    'settings.themeLight': 'Clar',
    'settings.themeSystem': 'Sistema',
    'settings.language': 'Idioma',
    'settings.languageHint': 'Idioma de la interfície per a etiquetes, dates i diàlegs',
    'settings.done': 'Fet',
  },
} as const;

export type TranslationKey = keyof typeof translations.en;

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const template: string = translations[locale][key] ?? translations.en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`,
  );
}

export function translateSource(locale: Locale, source: SourceKind): string {
  switch (source.kind) {
    case 'local':
      return translate(locale, 'source.local');
    case 'usb':
      return translate(locale, 'source.usb', { name: source.volume_name });
    case 'google_drive':
      return translate(locale, 'source.google_drive');
  }
}

export function translatePhase(locale: Locale, phase: ScanPhase): string {
  return translate(locale, `phase.${phase}` as TranslationKey);
}

function readStoredLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'es' || stored === 'ca') {
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'en',
      setLocale: () => {},
      t: (key, params) => translate('en', key, params),
    };
  }
  return ctx;
}
