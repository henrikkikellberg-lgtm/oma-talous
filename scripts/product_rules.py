"""Tuotenimien normalisointi: product_group (tarkka) + category (karkea) + pakkauskoko.

Säännöt käydään järjestyksessä, ensimmäinen osuma voittaa → tarkemmat ja "valmisruoka"-tyyppiset
säännöt ennen raaka-ainesääntöjä (esim. PEKONIPASTA on valmisruokaa, ei pekonia).
Nimi normalisoidaan pieniksi kirjaimiksi ennen vertailua (re.search).
Uuden kuitin tuotteet luokitellaan samoilla säännöillä; tuntemattomat → ('muu', 'muut').
"""
import re

R = []


def rule(cat, group, rx):
    R.append((re.compile(rx), group, cat))


# --- ei-ruoka ---
rule('vaatteet ja asusteet', 'vaatteet ja asusteet', r'kengät|hupparitakki|retkeilypaita|lippis|henkselit|\bsukat\b|m\.sukat|uimaboks|collegepus|totebag|matkakassi|uimalasit')
rule('elektroniikka', 'elektroniikka', r'kaapeli|laturi|sovite usb|lisävirta|valaisinjohto')
rule('koti ja rauta', 'koti ja rautakauppa', r'maalipesu|sivellin|maali-lakka|vaahtomuovitela|maalarinteippi|liimatiiv|silikonipuikko|karmitulppa|nailontulppa|kampanaula|kattokoukku|lukkosula|raastinrauta|lasta oliivi|pullasuti|juuresharja|mokkaharja|astiaharja|mikrokuituliina|musta multa|rapu serpentiini|opetellaan muotoja|tuoksukynttilä|grillitassu|jääpalat')
rule('kodinhoito', 'kodinhoito', r'wc-paperi|talouspaperi|wc-geeli|wc-puhd|wc puhd|yleispuhd|keittiösuihke|kylpyhuonesuihke|tehosuihke|pyykinpesu|pyykkietikka|huuhteluaine|astianpesu|konetiskitab|käsitiskiaine|lasol|sappisaippua|jätekassi|biojät|leivinarkki|alumiinifolio|kartonkilautanen|suod\.?\s?paperi|suodpussi|valkaisem\.suod|formil|w5 |poretabl')
rule('hygienia ja kosmetiikka', 'hygienia ja kosmetiikka', r'hammastahna|htahna|hammasharja|hamharja|hammaslank|hamtikku|hammastikku|\bdeo\b|shampoo|käsivoide|serum|seerumi|naamio|meikkivoide|irtopuuteri|makeup|confidence cream|monitoimivoide|baby cream|partaöljy|tehohoito|iwhite|blistex|freshbreath|\bpur cool|vatsa-suolisto|mynthon|avec pastill|oral-b|colgate|prof\. freshmint|xylitol|xylimax|h&h vart|cien men|dentalux|energise 300ml|antioxidant 300ml|hajust')
rule('kukat ja kasvit', 'kukat ja kasvit', r'tulppaani|pioni|ruusu kordana|viikkokimppu|amaryllis|hyasintti|krysanteemi|jalohortensia|neulavehka|avotakka|oksaneilikka|^deko$')
rule('muut', 'lehdet ja kortit', r'lehti nro|yhteishyvä-lehti|kortti ovh|lahjakassi|kassi pieni')
rule('ravintola ja palvelut', 'ravintola ja palvelut', r'noutopöytä|kahvi \(s\)|loistopesu|toimitus|keräily|pakkausmateriaalit')
rule('muut', 'vauvanruoka', r'mangosose 4 kk|vieroitusvalmiste')

# --- alkoholi ---
rule('alkoholi', 'siideri ja lonkero', r'siideri|cider|lonkero|long ?drink|\bld\b|l\.d\.|longdrink|seltzer|vodka|\bgin\b|mighty hard|hard pink|hard sour|hard summer|hard dry|old grapefruit|hs cosmo|olvilongdrink|light 0,5l tlk')
rule('alkoholi', 'olut', r'olut|lager|\bipa\b|neipa|sandels|\bkarhu\b|\bkoff\b|kronenbourg|k1664|san miguel|estrella|corona cero|aura bock|tuplapukki|kupari|keisari|stallion|radler')

# --- kahvi ja tee ---
rule('maitotuotteet', 'kerma', r'kahvikerma')
rule('kahvi ja tee', 'kahvi', r'kahvi|paahto hj|paahto sj|tumma paahto|juhla mokka|presidentti|löfbergs|kharisma|magnifika|lempeä sj|pausa sj|juhlasekoitus|classic sommar|^da capo$|kulta katriina|arvid nordquist|costa rica|parisien|cafe |nordic tumma|tumma sj|kesäkahv|jubileum')
rule('kahvi ja tee', 'tee', r'rooibos')

# --- valmisruoka ja valmissalaatit (ennen raaka-aineita) ---
rule('juomat', 'mehut', r'smoothie')
rule('valmisruoka', 'valmissalaatti', r'coleslaw|perunasalaatti|kurkkusalaatti|sinappikurkku|sinappi-kurkku|sinap\.kurkku|punajuurisalaat|punajuurisek|raastesal|katkarapusalaatti|savulohisalaatti|italiansalaatti|omenapunajuuri|tacosalaatti|pastasalaatti|kurkkuraaste|suosikkisal|lounassalaatti|grillisalaatti|grillilisuke|ruustinnan|vuohenjuustosalaatti|feta-kanasal|caesar|chili-katkarapusal|kurkkusalaatt|tonnikala-pasta')
rule('valmisruoka', 'keitto ja kiisseli', r'keitto(?!juur|kasvis|liha|kinkku)|keitt\b|marjakeitt|vadelmak\.|sekamtiiv')
rule('valmisruoka', 'puuro', r'riisipuuro|^puuro$')
rule('valmisruoka', 'pizza', r'pizza(?!jauho| ?juusto| ?raaste|kastike|suikale)|pinsa(?!pohja)|kebabpizza|spinaci')
rule('valmisruoka', 'sandwich ja wrap', r'sandwich|sandw\b|kolmioleip|kolmiol\.|wrap|kebabpatonki|juustopatonki|caesar patonki|kink.*croiss|kinkkujuusto|hot dog|hodari|briossihodari|the italian triangle|juustotasku|dave & jons')
rule('valmisruoka', 'valmisruoka', r'lasagne|lasagnette|laatikko|kiusaus|pekonipasta|lohipasta|kasvispasta|pinaattipasta|pasta \d+g|kevätkäärylee|cordon bleu|lihapullat tom|piiras|ohukainen|bowl|rostis|tikka masala|wok spicy|wok thai|fileepihvi|pinaattitaskut|paneerattu|ricotta-pi|hävikistä|karjalanpaisti|kalapuikot|kullanrapeat|täysjyväkala|kalaleike|silakkapihvi|pulled pork|kasvispihvit|kasvispannu|kasv\.pannu|kebabkastike|italian pata|jouluaitta|wok chili-inki|paistetut pe|uunirap|ranskanperuna|ranskalaiset|lankkuperuna|ristikkoperuna|hampurilai|mamman lihapullat|kunnon lihapull|lihapull|lihapyörykät|soijanugget|nuggetit|falafel')

# --- juomat ---
rule('juomat', 'vesi ja kivennäisvesi', r'kivennäisvesi|lähdevesi|mineraalivesi|plusvesi|heleä|mehukivennäis|mehukv|mehu\.kiv|sitruunasooda|tonic|pellegrino|jääpala')
rule('juomat', 'virvoitusjuomat', r'\bcola|coca|pepsi|jaffa|lemonade|booster|energiaj|red bull|reload|focus stellar|bcaa|b6\+b12|sinkki\+e|hawaiji|messina|jäätee|cascara|sima\b|koivunmahla|0,33l? tlk|0,33l? kmp|0,33l?$|0,355l|mang-pinea|mansikka & matcha|pineapple-peach|vadelma-sitr')
rule('juomat', 'mehut', r'smoothie|mehu|täysmehu|tuorep|glögi|glögg|appelsiini 0,5l')

rule('maitotuotteet', 'vanukas ja jälkiruoka', r'vanukas|protvan|proteiinivan|pannacotta|proteiinimousse|crème brul|creme brul|riisivälipala|wanhajan van|vadelma-vanilja')
rule('juusto', 'grilli- ja leipäjuusto', r'leipäjuusto')
rule('yrtit ja mausteet', 'mausteet ja liemet', r'savust\. paprika|kania paprika')
# --- makeiset, jäätelö, snacks (pullat ennen, koska "wiener") ---
rule('leipä ja leivonnaiset', 'pullat ja leivonnaiset', r'runeberg|croissant|laskiaispulla|mämmi|pasha|pulla(?!-pirtti)|munkki|viineri|wiener|donitsi|muffini|torttu|kakku|leivos|éclair|omenatasku|omenaletti|brezel|pain au chocolat|piparkak|pallopipari|kanelikreemi|sitr\.kreemitäyt|vaniljadonitsi|berliininmunkki|appelsiinitäyteke')
rule('makeiset ja snacks', 'jäätelö', r'jäätelö|jäätel|jäät\.|vaniljakermajä|puikko|tuutti|magnum|mochi|daim 850|veikeä|pingviini|kingis|almond|valkosuklaa&yuzu|classic passionhedelmä|kermakarameli 90ml')
rule('makeiset ja snacks', 'sipsit ja pähkinät', r'sipsi|perunalastu|lastut|chips|nacho|pähkinä|pähk\b|cashew|manteli|maapähk|merileväsnack|snack yrtit|pähkinäsekoitus|vöner|kebablastu|maalaisperunalastu|ransk\.perunam|vegan salty peanut|tortilla chip')
rule('makeiset ja snacks', 'makeiset ja keksit', r'suklaa|sukl\b|sukl\.|irtomakeiset|irtonamuja|makeis|lakumix|lakritsi|leijona|candy|panda|kitkat|tupla\b|tupla maxi|tupla king|\blion\b|geisha|pätkis|pätzerina|mentos|purukumi|jenkki|tutti frutti|taateli|halva|dragee|pääsiäispupu|skumppakuulat|aakkoset|remix|polly|filipinos|crunchy|bastogne|keksi|biscoff|\btuc\b|cookie|proteiinipatukka|patukka|kermatoffee|kinuski|tv mix|susu|exotic|monivit|ohraska|tiikerin päivä|pirteän maistuva|candyleffa|fruitmix')

rule('kasviproteiini', 'tofu ja kasviproteiini', r'tofu')
rule('säilykkeet ja kastikkeet', 'säilykkeet', r'voileipäkurkku')
# --- leipä ja piirakat ---
rule('leipä ja leivonnaiset', 'piirakat', r'piira|piirakka|riisipiir')
rule('leipä ja leivonnaiset', 'leipä', r'leipä|patonki|kakko|kauraviipaleet|pinsapohja|ruispal|reissum|sämpylä|säm\.|paahto|tortilla|rieska|näkkil|siemenrapeat|kaurapalat|kaurapala|puikula|\btaika\b|pikkuevä|siemenpala|palaruis|siivutettu|kaurasydän|kaura&hapanjuuri|retkieväs|myllykivi|isopaahto|focaccia|täysjyväpala|ohut ruis|ohut siemen|hapanjuuri|sitkas|rouskuva|pullava|kaurainen|jussin|primula|aitta|ohutruis|vehnä-kaura|siemenpalat|rosten|kaurarieska')

# --- maitotuotteet ---
rule('maitotuotteet', 'kasvijuoma', r'kaurajuoma|kauramaito')
rule('maitotuotteet', 'maitojuoma', r'maitojuoma|mehumaito|kiehu')
rule('maitotuotteet', 'maito rasvaton', r'rasvaton maito|rasvaton ma\b|rasvaton mai|lakt\.rasv|^pohjolanmeijeri rasvaton$')
rule('maitotuotteet', 'maito kevyt', r'kevytmaito')
rule('maitotuotteet', 'maito täys', r'täysmaito|täysmait|lakt\.mait')
rule('maitotuotteet', 'piimä ja kefir', r'piimä|kefir|ab-p')
rule('maitotuotteet', 'rahka', r'skyr|rahka')
rule('maitotuotteet', 'raejuusto', r'raejuus|raej\b|raej$|arkirae|\bkeso\b')
rule('maitotuotteet', 'jogurtti', r'jogurt|\bjog\b|jog\.|kauragurtti|kauraguri|kaurag\.|soijagurtti|soijag\.|soyg\.|prot\.?gurtti|proteiinigurtti|gefilus|^a\+ |\ba\+ |risifrutti|yoghurt|luonnonjog|jogur|taikamaku|pohjolan meijeri banaani|mangopassio|maustamatontuore|maustamat\. tuore|max valkosukl')
rule('maitotuotteet', 'proteiini- ja välipalajuoma', r'proteiinijuoma|highproteindrink|protpirt|prot\.pirtelö|välipalajuoma|jogurttijuoma|juotava|juot\.jog|juot jog')
rule('maitotuotteet', 'kerma', r'ruokakerma|ruoka \d+%|kasvirasvasekoit|kasvirasvas\.|ruokaker|ruokak$|kuohukerma|vispikerma|kuohuker|kookoskerma|r\.kerma|kaurakasvirasvasek|lak\.ruo|lakt\.ruok|lakt\. ru|lakt\. ke$|lakt\.kuoh|arki ker\.')
rule('maitotuotteet', 'kermaviili ja smetana', r'kermaviili|kevytviili|smetana|creme fraiche|ranskankerma|kermavi|kermav$|creme fr')
rule('juusto', 'tuorejuusto', r'tuorejuusto|tuorej|philadelphia|mascarpone|ricotta(?!&)|viola')
rule('maitotuotteet', 'vaniljakastike', r'vaniljakastike|vaaht vanilja|vanilla vanilja|flora vanilla|^vanilja$')

# --- juusto ---
rule('juusto', 'grilli- ja leipäjuusto', r'halloumi|grillijuusto|leipäjuusto')
rule('juusto', 'feta ja salaattijuusto', r'feta|salaattijuusto|salaattijuustok')
rule('juusto', 'mozzarella', r'mozzarell|\bmozz\b')
rule('juusto', 'juustoraaste', r'raaste|gratiinijuusto|pizzajuusto|juustoraaste')
rule('juusto', 'parmesaani', r'parmigiano|parm\.reggiano|gran castelli')
rule('juusto', 'sulatejuusto', r'sulatejuusto|sulatej|juustodippi|juustokastike|wilhelm perinteinen')
rule('juusto', 'juusto', r'juusto|arkigoudaviip|goudaviip|maasdam|emmental|cheddar|tilsiter|oltermanni|\bpolar\b(?! spring)|\baura\b|sinihome|valkohome|raclette|arkijuustovii|eränkävijä|apetina|savuhermanni|savuherm|katalonian carlos|hollantilainen vo|valio hyvä suomalainen a$|kermajuustoviip')

# --- rasvat ja öljyt ---
rule('kala ja äyriäiset', 'tonnikala', r'tonnikala|tonkalap')
rule('rasvat ja öljyt', 'oliiviöljy', r'oliiviöljy|oliiviölj|neitsytoliivi|primadonna|ladolia|ex\.virgin|extra virgin')
rule('rasvat ja öljyt', 'rypsiöljy', r'rypsiöljy(?!marg)|rypsi-rapsi|rapsiöljy')
rule('rasvat ja öljyt', 'margariini ja levite', r'margariini|margarii|kasvirasvalev|alentaja|oivariini|becel|rypsiöljymarg|\bkeiju\b')
rule('rasvat ja öljyt', 'voi', r'\bvoi\b|meijerivoi')

# --- munat ---
rule('munat', 'kananmunat', r'munat|kananmu|kananm\.|kananmuna|munia|kultamuna|kot-kot')

# --- kala ja äyriäiset ---
rule('kala ja äyriäiset', 'katkaravut', r'katkarap|katkarav|katkar\b|katkar\.|katk$|rapuviet|rapuvi$|ravunpyrstö|valkokatkar')
rule('kala ja äyriäiset', 'kirjolohi', r'kirjoloh|kirjol\.|kirjohi|kirjolohen')
rule('kala ja äyriäiset', 'lohi', r'lohi|kylmäsavulo|lohifile')
rule('kala ja äyriäiset', 'muu kala', r'leppäsavukala|\bkala\b')

# --- liha ---
rule('liha', 'jauheliha', r'jauheliha|jauhelih')
rule('liha', 'nakit', r'nakki|nakkimakkara|kunnon kuoreton')
rule('liha', 'makkara ja leikkele', r'makkara|makk\.|chorizo|salami|meetvursti|pepperoni|nduja|serrano|dulano|grillimaisteri maustam')
rule('liha', 'kinkku ja leikkele', r'kinkku|kink\.|palvi|saunapa|\bsaun$|kalkkuna|pekoni|\bleike\b|savusuikale|rotuk\.ham')
rule('liha', 'kana', r'\bkana(?!nmak)|kanamestari|kananpoj|kanafilee|kanaa\b')
rule('liha', 'muu liha', r'nauta|naudan|possu|porsas|sika-|kassler|paistivarras|keittolih|pororouhe|lihapiirakka')

# --- kasviproteiini ---
rule('kasviproteiini', 'tofu ja kasviproteiini', r'tofu|härkis|härkäpap|nyhtökaura|soijarouhe|soijasuikale|soijapapuhiut|soyappetit|kaura-siemenp|brgerpih|kasvispihvimix|mifu|\bsopu\b|pyörykkä|pyörykk|boltsi|kaurapyör|kasvissuikal|kasvisuikale|suikale|kikherne|kidney|linssi|papuja|pavut|edamame|härkäpapuro|papusekoi|valkoiset$')

# --- viljat, pasta, riisi, leivonta ---
rule('viljat ja pasta', 'kaurahiutale', r'kaurahiutale|elovena|cooking oat|kaurahiu|täysjyväkaurahiu')
rule('viljat ja pasta', 'mysli ja granola', r'mysli|granola')
rule('viljat ja pasta', 'pasta ja nuudeli', r'pasta|spaghetti|spagetti|makaroni|fusilli|farfalle|penne|rigatoni|fettucc|tagliatelle|pappardelle|tortelloni|gnocchi|lasagnelevy|orzo|nuudeli|udon|premiumpasta|combino')
rule('viljat ja pasta', 'riisi', r'riisi(?!puuro|piir|välipala|-muna)|basmati|jasmiini|arborio')
rule('viljat ja pasta', 'leivonta', r'jauho(?!inen)|taloussokeri|tomusokeri|\bsokeri\b|kuivahiiva|maissitärkkelys|kookoshiutale|siirappi|seesaminsiemen|sokerikuorrute|taikina|voitaikina|murotaik|piirakkat\.|vaniljasokeri|vanilja-aromi|rommiaromi|rusina$|^belbake')

# --- säilykkeet ja kastikkeet ---
rule('säilykkeet ja kastikkeet', 'tomaattisäilyke', r'tomaattimurska|tomaattipyre|tomaattisose|tom\.mu|polpa|tomaattivihannespyre|tuplakonsent|tomaattipyree|murska')
rule('säilykkeet ja kastikkeet', 'säilykkeet', r'oliivi|kalamon|latva-artisokka|aur\.?\s?kui|aurinkokuiv|suolakurkut|maustekurkku|kurkkuviip|amerikkalai.*kur|voileipäkurkku|hapankaal|hillosipuli|ananaspala|hed\. cocktail|mangoviipale|kookosmaito|esikeitetty maissi|jalapenoviip|jalapeno$|jalapenoviipale|viininlehti|täyt\.paprika|täyt\. perunagn|maissia|vihreitä papuja|aprikoosinpuol|paahdettu sipuli')
rule('säilykkeet ja kastikkeet', 'hillo', r'hillo|marmeladi|maribel')
rule('säilykkeet ja kastikkeet', 'kastikkeet ja dipit', r'ketsuppi|ketchup|kurkkumaj|kets\b|majonee|majon|\bmaj\.|aioli|sinappi|salsa|taco sauce|kastike|kastik|kast\.|\bkas$|pesto|bearnaise|hollandaise|dippi|sriracha|soijak|sambal|currytahna|curry|chilitahna|teriyaki|salaatinkast|balsamico|etikka|chili & valko|tzatziki|tsatsiki|hummus|bbq|valkosip&chili öljy|roastedgarli|mangoraja|sweet chi|ranch kas|tofun mausteseos|pizzakastike')

# --- peruna ja juurekset ---
rule('peruna ja juurekset', 'peruna', r'peruna|perunat|bataatti|annabelle|colomba|rock 1,5kg|jazzy')
rule('peruna ja juurekset', 'juurekset', r'porkkana|lanttu|punajuuri|palsternakka|keittojuures|juures|retiisi|inkivääri|naposteluporkkana')

# --- vihannekset ---
rule('vihannekset', 'tomaatti', r'tomaatti|tom\.$|tomaat|helmitomaatti|cocktailtomaatti|luumukirsikkatom|minitomaatti|pikkutom')
rule('vihannekset', 'kurkku', r'kurkku|kurkut')
rule('vihannekset', 'paprika', r'paprika(?! jauh|jauhe)|suippopaprika')
rule('vihannekset', 'salaatti ja lehtivihannekset', r'salaatti|jääsalaatti|jäävuori|rucola|lehtikaali|pinaatti|friseesal|salaattimix|salaattisek|salaattiskoit|keräsalaatti|vihersalaatti|rapea rose|hetki 50 g|rehti vihreä|perhesalaatt')
rule('vihannekset', 'sipuli ja valkosipuli', r'sipuli|salotti|purjo|valkosipuli')
rule('vihannekset', 'sienet', r'herkkusieni|sieni')
rule('vihannekset', 'muut vihannekset', r'kesäkurpitsa|kurpitsa|avokado|parsa|kukkakaali|parsakaali|broccolini|kaali|herne|maissi|chili|jalapeno|grillikasvik|wokmix|wok mix|wok vihannekset|herne-maissi|puutarhurin|vihannekset|papu|uuni&grillikasvik|grillikasvikset')

# --- hedelmät ja marjat ---
rule('hedelmät ja marjat', 'banaani', r'banaani')
rule('hedelmät ja marjat', 'mansikka', r'mansikka')
rule('hedelmät ja marjat', 'omena', r'omena|granlidin|honey crunch')
rule('hedelmät ja marjat', 'sitrushedelmät', r'appelsiini|mandariini|klementiini|satsuma|sitruuna|\blime\b|limetti|greippi')
rule('hedelmät ja marjat', 'viinirypäleet', r'rypäle')
rule('hedelmät ja marjat', 'marjat', r'mustikka|vadelma|kirsikka|karpalo')
rule('hedelmät ja marjat', 'kuivatut hedelmät', r'rusin|kuivattu|kuiv\. m|viikunat|hedelmäsnack|mums')
rule('hedelmät ja marjat', 'muut hedelmät', r'meloni|ananas|mango|nektariini|persikka|päärynä|luumu|persimon|kiivi')

# --- yrtit ja mausteet ---
rule('yrtit ja mausteet', 'yrtit', r'basilika|tilli|persilja|korianteri|timjami|minttu|ruohosipuli|oregano|rosmariini')
rule('yrtit ja mausteet', 'mausteet ja liemet', r'pippuri|paprika jauh|paprikajauhe|mauste|cajun|kurkuma|juustokumina|kardemumma|laakerilehti|meirami|yrttiseos|suola|valkosipulijauhe|liemi|liemikuutio|fondi|provence style')

SIZE_RE = re.compile(r'(?:(\d+)\s*[x×]\s*)?(\d+(?:[,.]\d+)?)\s*(kg|g|l|dl|cl|ml)\b', re.I)
UNIT_FACTOR = {'kg': ('kg', 1), 'g': ('kg', 0.001), 'l': ('l', 1), 'dl': ('l', 0.1), 'cl': ('l', 0.01), 'ml': ('l', 0.001)}

# Oletuspakkauskoot ryhmille, joiden nimessä kokoa ei yleensä ole (S-ryhmän "RASVATON MAITO" = 1 l)
DEFAULT_SIZE = {
    'maito rasvaton': (1.0, 'l'), 'maito kevyt': (1.0, 'l'), 'maito täys': (1.0, 'l'),
    'kahvi': (0.5, 'kg'),  # arvio: tavallinen kahvipaketti 500 g, kun nimessä ei kokoa
}


def classify(name):
    n = name.lower()
    for rx, group, cat in R:
        if rx.search(n):
            return group, cat
    return 'muu', 'muut'


def pack_size(name, group):
    last = None
    for last in SIZE_RE.finditer(name):
        pass  # viimeinen osuma (esim. "6X0,33L")
    if last:
        mult = int(last.group(1)) if last.group(1) else 1
        val = float(last.group(2).replace(',', '.'))
        unit, fac = UNIT_FACTOR[last.group(3).lower()]
        v = round(mult * val * fac, 4)
        if 0 < v < 50:
            return v, unit, 'name'
    if group in DEFAULT_SIZE:
        v, u = DEFAULT_SIZE[group]
        return v, u, 'default'
    return None, None, None


KIND_GROUP = {
    'deposit': ('pantti', 'pantit ja palautukset'), 'return': ('pullopalautus', 'pantit ja palautukset'),
    'bag': ('ostoskassi', 'muut'), 'service': ('palvelu', 'ravintola ja palvelut'),
    'fuel': ('polttoaine', 'polttoaine'), 'discount': ('kuittialennus', 'alennukset'),
}


def _q(v):
    if v is None:
        return 'NULL'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def map_sql(names):
    """SQL, joka lisää nimet product_mapiin (ei ylikirjoita käsin korjattuja) ja täyttää product_groupin."""
    out = []
    for n in sorted(set(names)):
        g, c = classify(n)
        v, u, src = pack_size(n, g)
        out.append('INSERT OR IGNORE INTO product_map (name,product_group,category,size_value,size_unit,size_source) VALUES ('
                   + ','.join(_q(x) for x in [n, g, c, v, u, src]) + ');')
    out.append("UPDATE purchase_items SET product_group = (SELECT m.product_group FROM product_map m WHERE m.name = purchase_items.name) "
               "WHERE kind = 'item' AND product_group IS NULL;")
    for k, (g, _) in KIND_GROUP.items():
        out.append(f"UPDATE purchase_items SET product_group = '{g}' WHERE kind = '{k}' AND product_group IS NULL;")
    return out
