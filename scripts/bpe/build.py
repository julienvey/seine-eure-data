# Assemble src/data/equipements.json à partir du relevé de la Base permanente des équipements (BPE, INSEE) :
#   comptes.txt : une ligne par commune de l'agglo, « code|TYPE:nombre TYPE:nombre … » (millésime 2025, au 1er janvier 2025) ;
#   trajets.txt : une ligne par commune, le trajet en voiture depuis la mairie jusqu'à l'équipement le plus proche de chacun des services de SERVICES,
#                 dans l'ordre de SERVICES : « minutes@km par la route@code INSEE de la commune de l'équipement@km à vol d'oiseau » (voir trajets.js) ;
# Le relevé se refait avec les scripts du LISEZMOI.md (l'API de l'INSEE n'est pas joignable depuis le conteneur de développement).
import json
from pathlib import Path

ICI = Path(__file__).resolve().parent
OUT = ICI.parent.parent / 'src' / 'data' / 'equipements.json'

LABELS = dict(l.split(' ', 1) for l in '''A104 Gendarmerie
A108 Conseil de prud’hommes
A121 Direction des finances publiques
A122 France Travail
A124 Maison de justice et du droit
A128 France services
A129 Mairie
A132 Tribunal de proximité
A133 Déchèterie
A140 Commissariat de police
A203 Banque
A205 Services funéraires
A206 Bureau de poste
A207 Relais poste
A208 Agence postale
A501 Coiffeur
A502 Vétérinaire
A504 Restaurant ou restauration rapide
B103 Magasin de bricolage
B104 Hypermarché
B105 Supermarché
B201 Supérette
B202 Épicerie
B204 Boucherie-charcuterie
B206 Poissonnerie
B207 Boulangerie-pâtisserie
B208 Fruits et légumes
B209 Commerce de boissons
B210 Autre commerce alimentaire
B302 Magasin de vêtements
B303 Équipement du foyer
B304 Magasin de chaussures
B306 Magasin de meubles
B307 Articles de sport et de loisirs
B309 Droguerie, quincaillerie
B310 Parfumerie
B311 Horlogerie-bijouterie
B312 Fleuriste, jardinerie, animalerie
B313 Opticien
B315 Matériel médical
B316 Station-service
B324 Librairie
B325 Papeterie, presse
B326 Borne de recharge électrique
C107 École maternelle
C108 École primaire
C109 École élémentaire
C201 Collège
C301 Lycée général ou technologique
C305 Lycée professionnel (section)
C610 Organisme de formation en apprentissage
D101 Hôpital (soins de courte durée)
D102 Soins de suite et réadaptation
D104 Établissement psychiatrique
D106 Urgences
D108 Centre de santé
D109 Psychiatrie en ambulatoire
D113 Maison de santé
D115 Protection maternelle et infantile
D265 Médecin généraliste
D266 Cardiologue
D269 Psychiatre
D270 Ophtalmologue
D271 ORL
D276 Gynécologue
D277 Dentiste
D278 Sage-femme
D279 Kinésithérapeute
D280 Pédicure-podologue
D281 Infirmier
D282 Orthophoniste
D302 Laboratoire d’analyses
D303 Ambulance
D307 Pharmacie
D401 Hébergement pour personnes âgées
D402 Soins à domicile (personnes âgées)
D403 Aide à domicile (personnes âgées)
D502 Crèche
D503 Lieu d’accueil enfant-parent
D504 Relais petite enfance
D505 Accueil de loisirs
D506 Centre social
D508 Espace de vie sociale
D509 Micro-crèche
E101 Taxi ou VTC
E108 Gare (intérêt régional)
E109 Gare (intérêt local)
F101 Bassin de natation
F102 Boulodrome
F103 Tennis
F106 Centre équestre
F107 Piste d’athlétisme
F108 Golf
F109 Parcours sportif
F111 Terrain de jeux extérieur
F113 Terrain de grands jeux
F114 Salle de combat
F116 Salle polyvalente
F119 Bowling
F120 Salle de remise en forme
F121 Gymnase
F127 Mur d’escalade
F129 Salle spécialisée
F130 Skatepark
F203 Boucle de randonnée
F303 Cinéma
F305 Conservatoire
F307 Bibliothèque
F312 Lieu d’exposition
F313 Patrimoine remarquable
F315 Spectacle vivant
G102 Hôtel
G103 Camping
G104 Office de tourisme'''.split('\n'))

# Services pour lesquels on mesure l'éloignement (même ordre que acces.txt).
SERVICES = [
    ('ecole', 'École primaire', ['C108', 'C109']),
    ('maternelle', 'École maternelle', ['C107']),
    ('college', 'Collège', ['C201']),
    ('lycee', 'Lycée', ['C301', 'C305']),
    ('generaliste', 'Médecin généraliste', ['D265']),
    ('pharmacie', 'Pharmacie', ['D307']),
    ('dentiste', 'Dentiste', ['D277']),
    ('infirmier', 'Infirmier', ['D281']),
    ('kine', 'Kinésithérapeute', ['D279']),
    ('ophtalmo', 'Ophtalmologue', ['D270']),
    ('cardio', 'Cardiologue', ['D266']),
    ('gyneco', 'Gynécologue ou sage-femme', ['D276', 'D278']),
    ('boulangerie', 'Boulangerie', ['B207']),
    ('supermarche', 'Supermarché', ['B104', 'B105']),
    ('epicerie', 'Épicerie ou supérette', ['B201', 'B202']),
    ('poste', 'Poste', ['A206', 'A207', 'A208']),
    ('banque', 'Banque', ['A203']),
    ('creche', 'Crèche ou accueil petite enfance', ['D502', 'D509', 'D504']),
    ('biblio', 'Bibliothèque', ['F307']),
    ('gymnase', 'Gymnase', ['F121']),
    ('piscine', 'Piscine', ['F101']),
    ('urgences', 'Urgences', ['D106']),
    ('gare', 'Gare', ['E108', 'E109']),
    ('ehpad', 'Maison de retraite', ['D401']),
    ('francesvc', 'France services', ['A128']),
    ('cinema', 'Cinéma', ['F303']),
    ('station', 'Station-service', ['B316']),
    ('labo', 'Laboratoire d’analyses', ['D302']),
]

# Totaux de l'ensemble de la BPE par commune (tous types, y compris les artisans du bâtiment, non détaillés ici).
TOTAUX = dict(p.split(':') for p in '27003:76 27005:31 27008:66 27013:18 27014:14 27015:24 27022:142 27025:24 27053:4 27124:8 27142:8 27168:6 27180:64 27184:1 27188:56 27191:81 27196:35 27249:22 27275:379 27313:15 27321:3 27322:47 27330:3 27332:51 27335:24 27348:66 27351:48 27365:46 27375:751 27382:8 27386:31 27394:13 27403:4 27412:27 27456:23 27458:72 27469:171 27471:4 27474:36 27483:16 27517:59 27528:116 27529:13 27534:11 27537:13 27539:8 27545:5 27553:11 27589:17 27598:45 27599:35 27616:62 27623:8 27624:20 27666:10 27676:45 27691:14 27697:18 27700:10 27701:410'.split())

# Somme sur les 585 communes de l'Eure (agglo comprise) des types détaillés ici, et population municipale de l'Eure (API Géo).
EURE = dict((k, int(v)) for k, v in (p.split(':') for p in 'A129:585 A501:811 A504:1300 B303:70 F102:369 F116:194 B210:73 F111:411 F203:223 A206:68 B201:28 B207:386 C108:262 D265:367 D279:392 D281:585 D307:140 D505:520 D509:51 E101:393 F103:176 F113:336 F121:133 F313:7 G102:84 B309:48 A205:88 A502:127 B313:135 G104:41 A133:57 B204:193 B326:252 C107:102 C109:156 D277:206 E109:8 F109:15 F114:67 F120:56 F127:24 F130:29 F307:116 D303:55 A104:37 A208:55 B202:168 B316:97 D280:113 D282:126 B302:331 B312:179 A121:10 A128:31 A203:221 B103:38 B105:104 B209:52 B304:42 B306:72 B310:47 B311:46 B315:59 B324:27 C201:68 C301:21 C305:6 D102:14 D115:34 D266:50 D302:24 D401:78 D402:17 D502:72 D504:45 D506:22 F101:21 F107:111 F129:75 F303:11 F312:13 G103:31 F106:85 A207:24 B104:23 D403:87 D508:23 E108:7 B208:53 F108:9 F119:3 B307:63 D113:30 D503:17 D271:8 A108:3 A122:8 A132:2 B206:18 B325:35 C610:51 D101:13 D104:18 D106:8 D108:20 D109:51 D270:36 D278:52 D276:15 D269:24 A124:4 A140:5 F305:5 F315:5'.split()))
POP_EURE = 602714

NOMS = {"27099": "Le Boulay-Morin", "27118": "Brosville", "27185": "Crestot", "27215": "Ecquetot", "27216": "Émalleville", "27229": "Évreux", "27247": "Flipou", "27261": "Fouqueville", "27299": "Gravigny", "27339": "Hondouville", "27342": "Houetteville", "27397": "Ménilles", "27422": "Muids", "27428": "Le Neubourg", "27439": "Normanville", "27470": "Pont-Saint-Pierre", "27473": "Port-Mort", "27486": "Quittebeuf", "27493": "Romilly-sur-Andelle", "27511": "Saint-Aubin-d'Écrosville", "27525": "Sainte-Colombe-près-Vernon", "27554": "La Chapelle-Longueville", "27562": "Saint-Marcel", "27593": "Saint-Pierre-des-Fleurs", "27638": "Le Thuit de l'Oison", "27677": "Venon", "27681": "Vernon", "76116": "Boos", "76165": "Caudebec-lès-Elbeuf", "76178": "Cléon", "76231": "Elbeuf", "76484": "Oissel-sur-Seine", "76561": "Saint-Aubin-lès-Elbeuf", "76575": "Saint-Étienne-du-Rouvray", "76640": "Saint-Pierre-lès-Elbeuf", "76705": "Tourville-la-Rivière"}

# Si scripts/fetch-equipements.py a tourné, ses totaux et son millésime remplacent les valeurs relevées à la main ci-dessus.
META = json.loads((ICI / 'meta.json').read_text()) if (ICI / 'meta.json').exists() else None
if META:
    TOTAUX = META['totaux']
    EURE = META['eure']

def lis(nom):
    return [l.split('|') for l in (ICI / nom).read_text(encoding='utf-8').strip().split('\n')]

# D274 (radiologues : un cabinet compte chaque médecin) fausse les totaux de santé : on ne le garde pas.
communes = {}
for code, s in lis('comptes.txt'):
    n = {}
    for p in s.split():
        k, v = p.split(':')
        if k in LABELS:
            n[k] = int(v)
    communes[code] = {'t': int(TOTAUX[code]), 'n': n}

acces = {}
for code, s in lis('trajets.txt'):
    liste = s.split(',')
    assert len(liste) == len(SERVICES), (code, len(liste))
    assert code in communes, code
    acces[code] = {}
    for (sid, _, _), v in zip(SERVICES, liste):
        if v != '-':
            mn, km, c, vo = v.split('@')
            acces[code][sid] = [float(mn), float(km), c, float(vo)]

out = {
    'releve': META['releve'] if META else '2025',
    'genere': META['genere'] if META else '2026-12-15',
    'labels': LABELS,
    'services': [{'id': a, 'label': b, 'types': c} for a, b, c in SERVICES],
    'communes': communes,
    'acces': acces,
    'noms': NOMS,
    'eure': {k: v for k, v in EURE.items() if k in LABELS},
    'popEure': POP_EURE,
}
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('écrit', OUT, OUT.stat().st_size, 'octets;', len(communes), 'communes')
