# Restauración del experimento Nosotros

Punto de restauración **AURA_NOSOTROS_BEFORE_REDESIGN**

El respaldo local se encuentra en `backups/nosotros-original/`. Su manifiesto registra Git, las rutas, los hashes SHA-256 originales y del rediseño, las dependencias y las capturas. El respaldo queda disponible hasta que se autorice expresamente su eliminación.

La palabra **REVERTIR**, enviada sola, autoriza restaurar inmediatamente este experimento. El alcance comprende el HTML, CSS y JavaScript de Nosotros y sus recursos derivados sin uso posterior. Los originales multimedia y los componentes compartidos quedan disponibles en sus rutas.

## Procedimiento

1. Ejecutar la verificación desde la carpeta Aurawebstudio.

   ```powershell
   python.exe .\docs\nosotros-redesign\restaurar.py
   ```

2. Aplicar la restauración al recibir **REVERTIR**.

   ```powershell
   python.exe .\docs\nosotros-redesign\restaurar.py --aplicar
   ```

3. Comparar los hashes restaurados con `manifest.json`. Si el archivo tuvo cambios posteriores independientes, revisar el resultado de la combinación de tres vías. Un solapamiento se identifica por ruta y se mantiene intacto hasta resolverlo.
4. Abrir `/pages/nosotros.html` en Google Chrome y verificar escritorio 1440 × 900 y móvil 390 × 844, con ambos temas. Comparar estructura, imágenes, enlaces, interacciones y apariencia con `backups/nosotros-original/capturas/`.
5. Informar las rutas restauradas, los recursos retirados y cualquier diferencia posterior conservada.

La restauración usa combinaciones por archivo. El respaldo original, el manifiesto y las evidencias se conservan. Los recursos derivados modificados o utilizados en otra pantalla se conservan.
