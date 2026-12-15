# Relevé de la BPE (INSEE)

Les données de la page Équipements sont un relevé fait à la main : `python3 scripts/bpe/build.py` assemble `src/data/equipements.json`
à partir de `comptes.txt` (équipements par commune) et `trajets.txt` (trajet jusqu'au plus proche, voir l'en-tête de `build.py`).

Pour refaire le relevé (le conteneur de développement ne joint pas l'INSEE, mais un navigateur oui) :
1. Ouvrir https://api.insee.fr/melodi/catalog/DS_BPE dans un navigateur.
2. Dans la console : télécharger `/melodi/file/DS_BPE/DS_BPE_2025_CSV_FR` (zip de 11 Mo : `DS_BPE_2025_data.csv`, `..._metadata.csv`),
   le décompresser (`DecompressionStream('deflate-raw')` sur l'entrée du zip), garder les lignes `GEO_OBJECT="COM"` des départements 27 et 76,
   `BPE_MEASURE="FACILITIES"`, colonnes GEO ; FACILITY_TYPE ; OBS_VALUE.
3. Trajets : coller `trajets.js` dans la console d'un onglet ouvert sur https://www.data.gouv.fr/ (relève la BPE géolocalisée 2026, 521 Mo, par morceaux ;
   calcule les trajets en voiture depuis la mairie avec le serveur public OSRM) et enregistrer la sortie dans `trajets.txt`. Compter une dizaine de minutes.
4. `python3 scripts/bpe/build.py`.
