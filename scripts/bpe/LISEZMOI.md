# Relevé de la BPE (INSEE)

Les données de la page Équipements sont un relevé fait à la main : `python3 scripts/bpe/build.py` assemble `src/data/equipements.json`
à partir de `comptes.txt` (équipements par commune) et `acces.txt` (distance au plus proche, voir l'en-tête de `build.py`).

Pour refaire le relevé (le conteneur de développement ne joint pas l'INSEE, mais un navigateur oui) :
1. Ouvrir https://api.insee.fr/melodi/catalog/DS_BPE dans un navigateur.
2. Dans la console : télécharger `/melodi/file/DS_BPE/DS_BPE_2025_CSV_FR` (zip de 11 Mo : `DS_BPE_2025_data.csv`, `..._metadata.csv`),
   le décompresser (`DecompressionStream('deflate-raw')` sur l'entrée du zip), garder les lignes `GEO_OBJECT="COM"` des départements 27 et 76,
   `BPE_MEASURE="FACILITIES"`, colonnes GEO ; FACILITY_TYPE ; OBS_VALUE.
3. Centres des communes : https://geo.api.gouv.fr/communes?codeDepartement=27&fields=code,nom,centre,population (idem 76).
4. Distance à vol d'oiseau (équirectangulaire) jusqu'à la commune la plus proche qui a au moins un équipement de chaque service de `SERVICES`.
