// Translations for all 20 global artistic domains, legacy sectors, 60 sub-categories,
// structure types, profile tags, and user roles across all 11 supported languages:
// fr, en, pt, es, ar, sw, af, mg, ti, so, am

export function normalizeCatalogKey(value) {
  return String(value || '')
    .replace(/[’`]/g, "'")
    .trim()
    .toLowerCase();
}

export const DOMAIN_TRANSLATIONS = {
  "Dessin, illustration et bande dessinée": {
    fr: "Dessin, illustration et bande dessinée",
    en: "Drawing, Illustration & Comics",
    pt: "Desenho, Ilustração e Banda Desenhada",
    es: "Dibujo, Ilustración y Cómic",
    ar: "الرسم والتوضيح والقصص المصورة",
    sw: "Uchoraji, Vielelezo na Vikatuni",
    af: "Tekening, Illustrasie en Strokiesprente",
    mg: "Sary, Fanehoana an-tsary sy Tantatra an-tsary",
    ti: "ስእሊ፡ መብርሂ ስእልን ኮሚክን",
    so: "Sawirka, Sawir-gacmeedka iyo Sheekooyinka Sawirrada leh",
    am: "ስዕል፣ ምሳሌያዊ ስዕል እና ኮሚክስ"
  },
  "Peinture, arts graphiques et art public": {
    fr: "Peinture, arts graphiques et art public",
    en: "Painting, Graphic Arts & Public Art",
    pt: "Pintura, Artes Gráficas e Arte Pública",
    es: "Pintura, Artes Gráficas y Arte Público",
    ar: "التصوير الزيتي والفنون الجرافيكية والفن العام",
    sw: "Upakaji Rangi, Sanaa ya Michoro na Sanaa ya Umma",
    af: "Skilderkuns, Grafiese Kuns en Openbare Kuns",
    mg: "Hosodoko, Zavakanto an-tsary ary Zavakanto ho an'ny daholobe",
    ti: "ቅብኣ፡ ግራፊክ ስነ-ጥበብን ህዝባዊ ስነ-ጥበብን",
    so: "Rinjiyeynta, Farshaxanka Garaafyada iyo Farshaxanka Bulshada",
    am: "ስዕል ቅብ፣ ግራፊክ ጥበባት እና የሕዝብ ጥበብ"
  },
  "Sculpture et arts de la matière": {
    fr: "Sculpture et arts de la matière",
    en: "Sculpture & Material Arts",
    pt: "Escultura e Artes da Matéria",
    es: "Escultura y Artes de la Materia",
    ar: "النحت وفنون المادة",
    sw: "Uchongaji na Sanaa ya Nyenzo",
    af: "Beeldhoukuns en Materiaalkuns",
    mg: "Sary sokitra sy Zavakanto momba ny akora",
    ti: "ቅርጻ-ቅርጽን ስነ-ጥበብ ንዋትን",
    so: "Farshaxanka Dhagaxa iyo Qalabka",
    am: "ቅርጻቅርጽ እና የቁሳቁስ ጥበባት"
  },
  "Photographie et image fixe": {
    fr: "Photographie et image fixe",
    en: "Photography & Still Image",
    pt: "Fotografia e Imagem Fixa",
    es: "Fotografía e Imagen Fija",
    ar: "التصوير الفوتوغرافي والصورة الثابتة",
    sw: "Upigaji Picha na Picha Tuli",
    af: "Fotografie en Stilbeeld",
    mg: "Faka-sary sy Sary tsy mihetsika",
    ti: "ስነ-ስእሊ (ፎቶግራፊ)ን ዘይንቀሳቐስ ምስልን",
    so: "Sawir-qaadista iyo Sawirka Taagan",
    am: "ፎቶግራፍ እና የማይንቀሳቀስ ምስል"
  },
  "Artisanat d'art : bois, fibres et cuir": {
    fr: "Artisanat d'art : bois, fibres et cuir",
    en: "Fine Crafts: Wood, Fibers & Leather",
    pt: "Artesanato Artístico: Madeira, Fibras e Couro",
    es: "Artesanía Artística: Madera, Fibras y Cuero",
    ar: "الحرف الفنية: الخشب والألياف والجلد",
    sw: "Ufundi wa Sanaa: Mbao, Nyuzi na Ngozi",
    af: "Kunshandwerk: Hout, Vesels en Leer",
    mg: "Asa tanana kanto: hazo, tady sy hoditra",
    ti: "ስነ-ጥበባዊ ኢደ-ጥበብ፡ ዕንጨይቲ፡ ቃንጫን ቆርበትን",
    so: "Farsamada Farshaxanka: Qoryaha, Xargaha iyo Hargaha",
    am: "ጥበባዊ እደ-ጥበብ፦ እንጨት፣ ፋይበር እና ቆዳ"
  },
  "Artisanat d'art : métal, verre, céramique et bijoux": {
    fr: "Artisanat d'art : métal, verre, céramique et bijoux",
    en: "Fine Crafts: Metal, Glass, Ceramics & Jewelry",
    pt: "Artesanato Artístico: Metal, Vidro, Cerâmica e Joalharia",
    es: "Artesanía Artística: Metal, Vidrio, Cerámica y Joyería",
    ar: "الحرف الفنية: المعدن والزجاج والسيراميك والمجوهرات",
    sw: "Ufundi wa Sanaa: Chuma, Kioo, Kauri na Vito",
    af: "Kunshandwerk: Metaal, Glas, Keramiek en Juweliersware",
    mg: "Asa tanana kanto: vy, fitaratra, tanimanga sy firavaka",
    ti: "ስነ-ጥበባዊ ኢደ-ጥበብ፡ ሓጺን፡ መስትያት፡ ሴራሚክን ስልማትን",
    so: "Farsamada Farshaxanka: Birta, Dhalooyinka, Dhoobada iyo Dahabka",
    am: "ጥበባዊ እደ-ጥበብ፦ ብረት፣ መስታወት፣ ሴራሚክ እና ጌጣጌጥ"
  },
  "Musique, chant et création sonore": {
    fr: "Musique, chant et création sonore",
    en: "Music, Singing & Sound Creation",
    pt: "Música, Canto e Criação Sonora",
    es: "Música, Canto y Creación Sonora",
    ar: "الموسيقى والغناء والإبداع الصوتي",
    sw: "Muziki, Uimbaji na Ubunifu wa Sauti",
    af: "Musiek, Sang en Klankskepping",
    mg: "Mozika, Hira ary Famoronana feo",
    ti: "ሙዚቃ፡ ደርፍን ፍጠራ ድምጽን",
    so: "Muusiga, Heesaha iyo Hal-abuurka Codka",
    am: "ሙዚቃ፣ ዘፈን እና የድምፅ ፈጠራ"
  },
  "Théâtre, dramaturgie et spectacle vivant": {
    fr: "Théâtre, dramaturgie et spectacle vivant",
    en: "Theater, Dramaturgy & Performing Arts",
    pt: "Teatro, Dramaturgia e Espetáculo ao Vivo",
    es: "Teatro, Dramaturgia y Artes Escénicas",
    ar: "المسرح والدراماتورجيا والفنون الأدائية الحية",
    sw: "Tamthilia, Uandishi wa Michezo na Sanaa za Jukwaani",
    af: "Teater, Dramaturgie en Uitvoerende Kunste",
    mg: "Teatra, Tantatra an-tsehatra ary Fampisehoana mivantana",
    ti: "ትያትር፡ ድራማን ቀጥታዊ ምርኢትን",
    so: "Masraxa, Riwaayadaha iyo Fanka Tooska ah",
    am: "ቲያትር፣ ድራማቱርጂ እና የመድረክ ጥበባት"
  },
  "Danse, cirque et arts du mouvement": {
    fr: "Danse, cirque et arts du mouvement",
    en: "Dance, Circus & Movement Arts",
    pt: "Dança, Circo e Artes do Movimento",
    es: "Danza, Circo y Artes del Movimiento",
    ar: "الرقص والسيرك وفنون الحركة",
    sw: "Ngoma, Sarakasi na Sanaa za Mwendo",
    af: "Dans, Sirkus en Bewegingskunste",
    mg: "Dihy, Cirque ary Zavakanto momba ny fihetsika",
    ti: "ሳዕስዒት፡ ሰርከስን ስነ-ጥበብ ምንቅስቓስን",
    so: "Qoob-ka-ciyaarka, Sirkaska iyo Fanka Dhaqdhaqaaqa",
    am: "ውዝዋዜ፣ ሰርከስ እና የእንቅስቃሴ ጥበባት"
  },
  "Littérature, oralité et édition": {
    fr: "Littérature, oralité et édition",
    en: "Literature, Orality & Publishing",
    pt: "Literatura, Oralidade e Edição",
    es: "Literatura, Oralidad y Edición",
    ar: "الأدب والفنون الشفهية والنشر",
    sw: "Fasihi, Sanaa Simulizi na Uchapishaji",
    af: "Letterkunde, Mondelinge Kuns en Uitgewery",
    mg: "Haisoratra, Lovantsofina am-bava ary Fanontana boky",
    ti: "ስነ-ጽሑፍ፡ ቃላዊ ስነ-ጥበብን ሕትመትን",
    so: "Suugaanta, Af-ka-hadalka iyo Daabacaadda",
    am: "ስነ-ጽሑፍ፣ የቃል ጥበብ እና ህትመት"
  },
  "Cinéma et réalisation audiovisuelle": {
    fr: "Cinéma et réalisation audiovisuelle",
    en: "Cinema & Audiovisual Production",
    pt: "Cinema e Realização Audiovisual",
    es: "Cine y Producción Audiovisual",
    ar: "السينما والإنتاج السمعي البصري",
    sw: "Sinema na Uzalishaji wa Sauti na Picha",
    af: "Rolprentkuns en Oudiovisuele Produksie",
    mg: "Sinema sy Famokarana horonan-tsary sy feo",
    ti: "ሲነማን ስነ-ፍርያት ድምጽን ምስልን",
    so: "Shaleemada iyo Wax-soo-saarka Maqalka iyo Muuqaalka",
    am: "ሲኒማ እና የኦዲዮቪዥዋል ዝግጅት"
  },
  "Animation, effets visuels et motion design": {
    fr: "Animation, effets visuels et motion design",
    en: "Animation, Visual Effects & Motion Design",
    pt: "Animação, Efeitos Visuais e Motion Design",
    es: "Animación, Efectos Visuales y Motion Design",
    ar: "الرسوم المتحركة والمؤثرات البصرية وتصميم الحركة",
    sw: "Uhuishaji, Athari za Kuona na Ubuni wa Mwendo",
    af: "Animasie, Visuele Effekte en Bewegingsontwerp",
    mg: "Sarimiaina, Effets visuels ary Motion design",
    ti: "ኣኒሜሽን፡ ስነ-ምስላዊ ውጽኢታትን ሞሽን ዲዛይንን",
    so: "Sawir-dhaqaaqa, Saamaynta Muuqaalka iyo Naqshadeynta Dhaqdhaqaaqa",
    am: "አኒሜሽን፣ የምስል ውጤቶች እና ሞሽን ዲዛይን"
  },
  "Radio, podcast et création audio": {
    fr: "Radio, podcast et création audio",
    en: "Radio, Podcast & Audio Creation",
    pt: "Rádio, Podcast e Criação Áudio",
    es: "Radio, Pódcast y Creación de Audio",
    ar: "الراديو والبودكاست والإبداع الصوتي",
    sw: "Redio, Podikasti na Ubunifu wa Sauti",
    af: "Radio, Podsending en Klankskepping",
    mg: "Radio, Podcast ary Famoronana audio",
    ti: "ሬድዮ፡ ፖድካስትን ፍጠራ ኦድዮን",
    so: "Raadiyaha, Podcast iyo Hal-abuurka Codka",
    am: "ሬዲዮ፣ ፖድካስት እና የድምፅ ፈጠራ"
  },
  "Jeu vidéo, mondes virtuels et médias interactifs": {
    fr: "Jeu vidéo, mondes virtuels et médias interactifs",
    en: "Video Games, Virtual Worlds & Interactive Media",
    pt: "Videojogos, Mundos Virtuais e Média Interativos",
    es: "Videojuegos, Mundos Virtuales y Medios Interactivos",
    ar: "ألعاب الفيديو والعوالم الافتراضية والوسائط التفاعلية",
    sw: "Michezo ya Video, Ulimwengu Pepe na Vyombo Shirikishi",
    af: "Videospeletjies, Virtuele Wêrelde en Interaktiewe Media",
    mg: "Lalao video, Tontolo virtoaly ary Haino aman-jery ifandraisana",
    ti: "ጸወታ ቪድዮ፡ ምናባዊ ዓለማትን መራኸቢ ሚድያን",
    so: "Ciyaaraha Fiidyaha, Adduunyada Dhalanteedka iyo Warbaahinta Isdhexgalka",
    am: "የቪዲዮ ጨዋታዎች፣ ምናባዊ ዓለማት እና በይነተገናኝ ሚዲያ"
  },
  "Design graphique, communication et publicité créative": {
    fr: "Design graphique, communication et publicité créative",
    en: "Graphic Design, Communication & Creative Advertising",
    pt: "Design Gráfico, Comunicação e Publicidade Criativa",
    es: "Diseño Gráfico, Comunicación y Publicidad Creativa",
    ar: "التصميم الجرافيكي والاتصال والإعلان الإبداعي",
    sw: "Ubuni wa Picha, Mawasiliano na Matangazo ya Ubunifu",
    af: "Grafiese Ontwerp, Kommunikasie en Kreatiewe Reklame",
    mg: "Famolavolana sary, Serasera ary Dokam-barotra kanto",
    ti: "ግራፊክ ዲዛይን፡ ርክብን ፈጠራዊ መወዓውዕን",
    so: "Naqshadeynta Garaafyada, Isgaarsiinta iyo Xayeysiinta Hal-abuurka",
    am: "ግራፊክ ዲዛይን፣ ኮሙኒኬሽን እና የፈጠራ ማስታወቂያ"
  },
  "Design d'objet, mode et arts du vêtement": {
    fr: "Design d'objet, mode et arts du vêtement",
    en: "Object Design, Fashion & Apparel Arts",
    pt: "Design de Objeto, Moda e Artes do Vestuário",
    es: "Diseño de Objetos, Moda y Artes del Vestido",
    ar: "تصميم المنتجات والموضة وفنون الأزياء",
    sw: "Ubuni wa Vitu, Mitindo na Sanaa ya Mavazi",
    af: "Voorwerpontwerp, Mode en Kledingkunste",
    mg: "Famolavolana zavatra, Lamaody ary Zavakanto momba ny fitafiana",
    ti: "ዲዛይን ኣቕሑ፡ ፋሽንን ስነ-ጥበብ ክዳንን",
    so: "Naqshadeynta Shayga, Dharka iyo Fanka Labbiska",
    am: "የቁሳቁስ ዲዛይን፣ ፋሽን እና የልብስ ጥበባት"
  },
  "Architecture, paysage et scénographie": {
    fr: "Architecture, paysage et scénographie",
    en: "Architecture, Landscape & Scenography",
    pt: "Arquitetura, Paisagismo e Cenografia",
    es: "Arquitectura, Paisajismo y Escenografía",
    ar: "العمارة وتنسيق الحدائق والسينوغرافيا",
    sw: "Usanifu Majengo, Mandhari na Senografia",
    af: "Argitektuur, Landskap en Senografie",
    mg: "Maritrano, Tontolo iainana ary Haingo sehatra",
    ti: "ስነ-ህንጻ፡ ቅርጺ መሬትን ስነ-መድረኽን",
    so: "Dhismaha, Qurxinta Deegaanka iyo Senoograafiyada",
    am: "ሥነ-ሕንጻ፣ የመልክዓ ምድር ንድፍ እና ስነ-መድረክ"
  },
  "Patrimoine, traditions et fêtes": {
    fr: "Patrimoine, traditions et fêtes",
    en: "Heritage, Traditions & Festivals",
    pt: "Património, Tradições e Festivais",
    es: "Patrimonio, Tradiciones y Festivales",
    ar: "التراث والتقاليد والمهرجانات",
    sw: "Urithi, Mila na Sherehe",
    af: "Erfenis, Tradisies en Feeste",
    mg: "Vakoka, Fomban-drazana ary Fety",
    ti: "ውርሻ፡ ልምድታትን በዓላትን",
    so: "Dhaxalka, Dhaqanka iyo Ciidaha",
    am: "ቅርስ፣ ወጎች እና በዓላት"
  },
  "Gastronomie, art floral et arts éphémères": {
    fr: "Gastronomie, art floral et arts éphémères",
    en: "Gastronomy, Floral Art & Ephemeral Arts",
    pt: "Gastronomia, Arte Floral e Artes Efémeras",
    es: "Gastronomía, Arte Floral y Artes Efímeras",
    ar: "فن الطهي وفن الزهور والفنون العابرة",
    sw: "Sanaa ya Mapishi, Sanaa ya Maua na Sanaa za Muda",
    af: "Gastronomie, Blommekuns en Verganklike Kunste",
    mg: "Zavakanto ara-tsakafo, Haingo voninkazo ary Zavakanto mandalo",
    ti: "ስነ-መግቢ፡ ስነ-ዕምባባን ግዜያዊ ስነ-ጥበብን",
    so: "Cunto-karinta Farshaxanka, Fanka Ubaxa iyo Fanka Ku-meel-gaarka ah",
    am: "ጋስትሮኖሚ፣ የአበባ ጥበብ እና ጊዜያዊ ጥበባት"
  },
  "Métiers transversaux du secteur artistique": {
    fr: "Métiers transversaux du secteur artistique",
    en: "Cross-disciplinary Artistic Professions",
    pt: "Profissões Transversais do Setor Artístico",
    es: "Profesiones Transversales del Sector Artístico",
    ar: "المهن المشتركة في القطاع الفني",
    sw: "Taaluma Mtambuka za Sekta ya Sanaa",
    af: "Oorkoepelende Kunsberoepe",
    mg: "Asa mifandray amin'ny sehatry ny zavakanto",
    ti: "ሓባራዊ ሞያታት ዓውዲ ስነ-ጥበብ",
    so: "Xirfadaha Isku-dhafan ee Qaybta Farshaxanka",
    am: "የጥበብ ዘርፍ ተሻጋሪ ሙያዎች"
  },
  // Legacy domains
  "Visual Arts": {
    fr: "Arts Visuels", en: "Visual Arts", pt: "Artes Visuais", es: "Artes Visuales",
    ar: "الفنون البصرية", sw: "Sanaa za Kuona", af: "Visuele Kunste", mg: "Zavakanto hita maso",
    ti: "ስነ-ጥበብ ምስሊ", so: "Farshaxanka Muuqaalka", am: "የእይታ ጥበባት"
  },
  "Arts Visuels": {
    fr: "Arts Visuels", en: "Visual Arts", pt: "Artes Visuais", es: "Artes Visuales",
    ar: "الفنون البصرية", sw: "Sanaa za Kuona", af: "Visuele Kunste", mg: "Zavakanto hita maso",
    ti: "ስነ-ጥበብ ምስሊ", so: "Farshaxanka Muuqaalka", am: "የእይታ ጥበባት"
  },
  "Performing Arts": {
    fr: "Arts du Spectacle", en: "Performing Arts", pt: "Artes Performativas", es: "Artes Escénicas",
    ar: "الفنون الأدائية", sw: "Sanaa za Maonyesho", af: "Uitvoerende Kunste", mg: "Zavakanto an-tsehatra",
    ti: "ስነ-ጥበብ ምርኢት", so: "Fanka Masraxa", am: "የመድረክ ጥበባት"
  },
  "Arts du Spectacle": {
    fr: "Arts du Spectacle", en: "Performing Arts", pt: "Artes Performativas", es: "Artes Escénicas",
    ar: "الفنون الأدائية", sw: "Sanaa za Maonyesho", af: "Uitvoerende Kunste", mg: "Zavakanto an-tsehatra",
    ti: "ስነ-ጥበብ ምርኢት", so: "Fanka Masraxa", am: "የመድረክ ጥበባት"
  },
  "Music": {
    fr: "Musique", en: "Music", pt: "Música", es: "Música",
    ar: "الموسيقى", sw: "Muziki", af: "Musiek", mg: "Mozika",
    ti: "ሙዚቃ", so: "Muusiga", am: "ሙዚቃ"
  },
  "Musique": {
    fr: "Musique", en: "Music", pt: "Música", es: "Música",
    ar: "الموسيقى", sw: "Muziki", af: "Musiek", mg: "Mozika",
    ti: "ሙዚቃ", so: "Muusiga", am: "ሙዚቃ"
  },
  "Literature": {
    fr: "Littérature", en: "Literature", pt: "Literatura", es: "Literatura",
    ar: "الأدب", sw: "Fasihi", af: "Letterkunde", mg: "Haisoratra",
    ti: "ስነ-ጽሑፍ", so: "Suugaanta", am: "ስነ-ጽሑፍ"
  },
  "Littérature": {
    fr: "Littérature", en: "Literature", pt: "Literatura", es: "Literatura",
    ar: "الأدب", sw: "Fasihi", af: "Letterkunde", mg: "Haisoratra",
    ti: "ስነ-ጽሑፍ", so: "Suugaanta", am: "ስነ-ጽሑፍ"
  },
  "Cinema & Media": {
    fr: "Cinéma & Médias", en: "Cinema & Media", pt: "Cinema e Média", es: "Cine y Medios",
    ar: "السينما والإعلام", sw: "Sinema na Vyombo vya Habari", af: "Rolprent en Media", mg: "Sinema sy Haino aman-jery",
    ti: "ሲነማን ሚድያን", so: "Shaleemada iyo Warbaahinta", am: "ሲኒማ እና ሚዲያ"
  },
  "Cinéma & Médias": {
    fr: "Cinéma & Médias", en: "Cinema & Media", pt: "Cinema e Média", es: "Cine y Medios",
    ar: "السينما والإعلام", sw: "Sinema na Vyombo vya Habari", af: "Rolprent en Media", mg: "Sinema sy Haino aman-jery",
    ti: "ሲነማን ሚድያን", so: "Shaleemada iyo Warbaahinta", am: "ሲኒማ እና ሚዲያ"
  },
  "Fashion & Design": {
    fr: "Mode & Design", en: "Fashion & Design", pt: "Moda e Design", es: "Moda y Diseño",
    ar: "الموضة والتصميم", sw: "Mitindo na Ubuni", af: "Mode en Ontwerp", mg: "Lamaody sy Design",
    ti: "ፋሽንን ዲዛይንን", so: "Dharka iyo Naqshadeynta", am: "ፋሽን እና ዲዛይን"
  },
  "Mode & Design": {
    fr: "Mode & Design", en: "Fashion & Design", pt: "Moda e Design", es: "Moda y Diseño",
    ar: "الموضة والتصميم", sw: "Mitindo na Ubuni", af: "Mode en Ontwerp", mg: "Lamaody sy Design",
    ti: "ፋሽንን ዲዛይንን", so: "Dharka iyo Naqshadeynta", am: "ፋሽን እና ዲዛይን"
  },
  "Digital & New Media": {
    fr: "Art Numérique", en: "Digital & New Media", pt: "Arte Digital", es: "Arte Digital",
    ar: "الفن الرقمي", sw: "Sanaa ya Kidijitali", af: "Digitale Kuns", mg: "Zavakanto nomerika",
    ti: "ዲጂታላዊ ስነ-ጥበብ", so: "Farshaxanka Dijitaalka ah", am: "ዲጂታል ጥበብ"
  },
  "Art Numérique": {
    fr: "Art Numérique", en: "Digital & New Media", pt: "Arte Digital", es: "Arte Digital",
    ar: "الفن الرقمي", sw: "Sanaa ya Kidijitali", af: "Digitale Kuns", mg: "Zavakanto nomerika",
    ti: "ዲጂታላዊ ስነ-ጥበብ", so: "Farshaxanka Dijitaalka ah", am: "ዲጂታል ጥበብ"
  },
  "Craft & Cultural Heritage": {
    fr: "Artisanat & Patrimoine", en: "Craft & Cultural Heritage", pt: "Artesanato e Património", es: "Artesanía y Patrimonio",
    ar: "الحرف والتراث الثقافي", sw: "Ufundi na Urithi wa Utamaduni", af: "Handwerk en Kulturele Erfenis", mg: "Asa tanana sy Vakoka",
    ti: "ኢደ-ጥበብን ባህላዊ ውርሻን", so: "Farsamada iyo Dhaxalka Dhaqanka", am: "እደ-ጥበብ እና ባህላዊ ቅርስ"
  },
  "Artisanat & Patrimoine": {
    fr: "Artisanat & Patrimoine", en: "Craft & Cultural Heritage", pt: "Artesanato e Património", es: "Artesanía y Patrimonio",
    ar: "الحرف والتراث الثقافي", sw: "Ufundi na Urithi wa Utamaduni", af: "Handwerk en Kulturele Erfenis", mg: "Asa tanana sy Vakoka",
    ti: "ኢደ-ጥበብን ባህላዊ ውርሻን", so: "Farsamada iyo Dhaxalka Dhaqanka", am: "እደ-ጥበብ እና ባህላዊ ቅርስ"
  }
};

export const CATEGORY_TRANSLATIONS = {
  "Dessin d'art": { fr: "Dessin d'art", en: "Fine Drawing", pt: "Desenho Artístico", es: "Dibujo Artístico", ar: "الرسم الفني", sw: "Uchoraji wa Sanaa", af: "Kuns-tekening", mg: "Sary kanto", ti: "ስነ-ስእሊ", so: "Sawirka Farshaxanka", am: "ጥበባዊ ስዕል" },
  "Illustration": { fr: "Illustration", en: "Illustration", pt: "Ilustração", es: "Ilustración", ar: "الرسوم التوضيحية", sw: "Vielelezo", af: "Illustrasie", mg: "Fanehoana an-tsary", ti: "መብርሂ ስእሊ", so: "Sawir-gacmeedka", am: "ምሳሌያዊ ስዕል" },
  "Bande dessinée et narration": { fr: "Bande dessinée et narration", en: "Comics & Sequential Art", pt: "Banda Desenhada e Narrativa", es: "Cómic y Narrativa Secuencial", ar: "القصص المصورة والسرد", sw: "Vikatuni na Simulizi", af: "Strokiesprente en Vertelling", mg: "Tantatra an-tsary", ti: "ኮሚክን ዛንታን", so: "Sheekooyinka Sawirrada", am: "ኮሚክስ እና ተከታታይ ጥበብ" },
  "Peinture": { fr: "Peinture", en: "Painting", pt: "Pintura", es: "Pintura", ar: "التصوير والرسم", sw: "Upakaji Rangi", af: "Skilderkuns", mg: "Hosodoko", ti: "ቅብኣ", so: "Rinjiyeynta", am: "ስዕል ቅብ" },
  "Estampe et techniques imprimées": { fr: "Estampe et techniques imprimées", en: "Printmaking", pt: "Gravura e Impressão", es: "Grabado y Técnicas Impresas", ar: "الطباعة الفنية والحفر", sw: "Uchapaji wa Sanaa", af: "Drukkuns", mg: "Printy kanto", ti: "ስነ-ሕትመት", so: "Daabacaadda Farshaxanka", am: "ህትመት ጥበብ" },
  "Art dans l'espace public": { fr: "Art dans l'espace public", en: "Public Art", pt: "Arte no Espaço Público", es: "Arte en el Espacio Público", ar: "الفن في الفضاء العام", sw: "Sanaa ya Maeneo ya Umma", af: "Openbare Kuns", mg: "Zavakanto eny amin'ny toerana iombonana", ti: "ህዝባዊ ስነ-ጥበብ", so: "Farshaxanka Goobaha Dadweynaha", am: "የሕዝብ ቦታ ጥበብ" },
  "Volumes et matériaux": { fr: "Volumes et matériaux", en: "Volumes & Materials", pt: "Volumes e Materiais", es: "Volúmenes y Materiales", ar: "الأحجام والمواد", sw: "Maumbo na Nyenzo", af: "Volumes en Materiale", mg: "Endrika sy Akora", ti: "ቅርጽን ንዋትን", so: "Muuqaallada iyo Qalabka", am: "መጠኖች እና ቁሳቁሶች" },
  "Formes contemporaines": { fr: "Formes contemporaines", en: "Contemporary Forms", pt: "Formas Contemporâneas", es: "Formas Contemporáneas", ar: "الأشكال المعاصرة", sw: "Miundo ya Kisasa", af: "Kontemporêre Vorme", mg: "Endrika ankehitriny", ti: "ዘመናዊ ቅርጽታት", so: "Qaababka Casriga ah", am: "ዘመናዊ ቅርጾች" },
  "Prises de vue": { fr: "Prises de vue", en: "Shooting & Capture", pt: "Captação de Imagem", es: "Tomas Fotográficas", ar: "التصوير والالتقاط", sw: "Upigaji Picha", af: "Opnames en Vaslegging", mg: "Faka-sary", ti: "ስእሊ ምልዓል", so: "Sawir-qaadista", am: "ፎቶ ማንሳት" },
  "Fabrication de l'image": { fr: "Fabrication de l'image", en: "Image Processing & Curation", pt: "Processamento e Curadoria de Imagem", es: "Procesamiento y Curaduría de Imagen", ar: "معالجة الصورة وحفظها", sw: "Usindikaji wa Picha", af: "Beeldverwerking en Kurasie", mg: "Fikarakarana sary", ti: "ምስንዳእ ምስሊ", so: "Habaynta Sawirka", am: "የምስል ማቀነባበር እና ጥበቃ" },
  "Bois": { fr: "Bois", en: "Wood", pt: "Madeira", es: "Madera", ar: "الخشب", sw: "Mbao", af: "Hout", mg: "Hazo", ti: "ዕንጨይቲ", so: "Qoryaha", am: "እንጨት" },
  "Textiles et fibres": { fr: "Textiles et fibres", en: "Textiles & Fibers", pt: "Têxteis e Fibras", es: "Textiles y Fibras", ar: "المنسوجات والألياف", sw: "Nguo na Nyuzi", af: "Tekstiele en Vesels", mg: "Lamba sy Tady", ti: "ዓለባን ቃንጫን", so: "Dharka iyo Xargaha", am: "ጨርቃጨርቅ እና ፋይበር" },
  "Cuir et matières souples": { fr: "Cuir et matières souples", en: "Leather & Soft Materials", pt: "Couro e Materiais Flexíveis", es: "Cuero y Materiales Blandos", ar: "الجلد والمواد المرنة", sw: "Ngozi na Nyenzo Laini", af: "Leer en Sagte Materiale", mg: "Hoditra sy Akora malefaka", ti: "ቆርበትን ልስሉስ ንዋትን", so: "Hargaha iyo Qalabka Jilicsan", am: "ቆዳ እና ለስላሳ ቁሳቁሶች" },
  "Métal et parure": { fr: "Métal et parure", en: "Metalwork & Adornment", pt: "Metal e Adorno", es: "Metal y Joyería", ar: "المعدن والحلي", sw: "Chuma na Mapambo", af: "Metaalwerk en Versiering", mg: "Vy sy Firavaka", ti: "ሓጺንን ስልማትን", so: "Birta iyo Qurxinta", am: "ብረት እና ጌጣጌጥ" },
  "Verre": { fr: "Verre", en: "Glass", pt: "Vidro", es: "Vidrio", ar: "الزجاج", sw: "Kioo", af: "Glas", mg: "Fitaratra", ti: "መስትያት", so: "Dhalada", am: "መስታወት" },
  "Terre et céramique": { fr: "Terre et céramique", en: "Clay & Ceramics", pt: "Barro e Cerâmica", es: "Barro y Cerámica", ar: "الطين والسيراميك", sw: "Udongo na Kauri", af: "Klei en Keramiek", mg: "Tanimanga sy Seramika", ti: "ጭቃን ሴራሚክን", so: "Dhoobada iyo Siiraamiga", am: "ሸክላ እና ሴራሚክ" },
  "Autres matières": { fr: "Autres matières", en: "Other Materials", pt: "Outros Materiais", es: "Otros Materiales", ar: "مواد أخرى", sw: "Nyenzo Nyingine", af: "Ander Materiale", mg: "Akora hafa", ti: "ካልኦት ንዋት", so: "Qalab Kale", am: "ሌሎች ቁሳቁሶች" },
  "Composition et écriture": { fr: "Composition et écriture", en: "Composition & Songwriting", pt: "Composição e Escrita", es: "Composición y Letra", ar: "التأليف والكتابة الموسيقية", sw: "Utunzi wa Muziki", af: "Komposisie en Liedjieskryf", mg: "Famoronana hira", ti: "ቅንብርን ጽሕፈትን", so: "Hal-abuurka iyo Qorista Heesaha", am: "ቅንብር እና የዘፈን ጽሑፍ" },
  "Interprétation": { fr: "Interprétation", en: "Performance", pt: "Interpretação", es: "Interpretación", ar: "الأداء والعزف", sw: "Uimbaji na Upigaji Ala", af: "Uitvoering", mg: "Fampisehoana", ti: "ምርኢት", so: "Bandhigga", am: "ትወና እና አቀራረብ" },
  "Production et son": { fr: "Production et son", en: "Production & Sound", pt: "Produção e Som", es: "Producción y Sonido", ar: "الإنتاج والهندسة الصوتية", sw: "Uzalishaji na Sauti", af: "Produksie en Klank", mg: "Famokarana sy Feo", ti: "ፍርያትን ድምጽን", so: "Wax-soo-saarka iyo Codka", am: "ዝግጅት እና ድምፅ" },
  "Instruments et transmission": { fr: "Instruments et transmission", en: "Instruments & Teaching", pt: "Instrumentos e Ensino", es: "Instrumentos y Enseñanza", ar: "الآلات الموسيقية والتعليم", sw: "Ala za Muziki na Mafunzo", af: "Instrumente en Onderrig", mg: "Zavamaneno sy Fampianarana", ti: "መሳርሒታትን ትምህርትን", so: "Qalabka Muusiga iyo Barista", am: "የሙዚቃ መሳሪያዎች እና ማስተማር" },
  "Écriture et jeu": { fr: "Écriture et jeu", en: "Playwriting & Acting", pt: "Escrita e Interpretação", es: "Escritura y Actuación", ar: "الكتابة والتمثيل", sw: "Uandishi na Uigizaji", af: "Toneelskryf en Toneelspel", mg: "Soratra sy Fisehoana", ti: "ጽሕፈትን ምውሳእን", so: "Qorista iyo Jilitaanka", am: "ድራማ ጽሑፍ እና ትወና" },
  "Direction et plateau": { fr: "Direction et plateau", en: "Direction & Stage", pt: "Direção e Palco", es: "Dirección y Escenario", ar: "الإخراج وإدارة المسرح", sw: "Uongozaji na Jukwaa", af: "Regie en Verhoog", mg: "Fitantanana sy Sehatra", ti: "ምምራሕን መድረኽን", so: "Hagidda iyo Masraxa", am: "አቅጣጫ እና መድረክ" },
  "Décors et techniques": { fr: "Décors et techniques", en: "Scenography & Technical Arts", pt: "Cenografia e Técnicas", es: "Escenografía y Técnicas", ar: "الديكور والتقنيات المسرحية", sw: "Mapambo na Ufundi wa Jukwaani", af: "Dekor en Tegniese Kunste", mg: "Haingo sy Teknika", ti: "መመላኽዕን ቴክኒክን", so: "Qurxinta iyo Farsamada", am: "መድረክ ዲኮር እና ቴክኒካል ጥበባት" },
  "Danse": { fr: "Danse", en: "Dance", pt: "Dança", es: "Danza", ar: "الرقص", sw: "Ngoma", af: "Dans", mg: "Dihy", ti: "ሳዕስዒት", so: "Qoob-ka-ciyaarka", am: "ውዝዋዜ" },
  "Cirque et arts de rue": { fr: "Cirque et arts de rue", en: "Circus & Street Arts", pt: "Circo e Artes de Rua", es: "Circo y Artes de Calle", ar: "السيرك وفنون الشارع", sw: "Sarakasi na Sanaa za Mitaani", af: "Sirkus en Straatkunste", mg: "Cirque sy Zavakanto an-dalambe", ti: "ሰርከስን ስነ-ጥበብ ጎደናን", so: "Sirkaska iyo Fanka Waddooyinka", am: "ሰርከስ እና የጎዳና ጥበባት" },
  "Pratiques croisées": { fr: "Pratiques croisées", en: "Cross-disciplinary Movement", pt: "Práticas Cruzadas", es: "Prácticas Cruzadas", ar: "الممارسات المشتركة", sw: "Mbinu Mchanganyiko", af: "Kruisdissiplinêre Beweging", mg: "Fomba mifampiditra", ti: "ሕውስዋስ ተግባራት", so: "Dhaqdhaqaaqa Isku-dhafan", am: "የተቀላቀሉ የእንቅስቃሴ ጥበባት" },
  "Écriture": { fr: "Écriture", en: "Writing", pt: "Escrita", es: "Escritura", ar: "الكتابة الأدبية", sw: "Uandishi", af: "Skryfwerk", mg: "Soratra", ti: "ጽሕፈት", so: "Qoraalka", am: "ጽሑፍ" },
  "Oralité": { fr: "Oralité", en: "Oral Arts & Storytelling", pt: "Oralidade", es: "Oralidad", ar: "الفنون الشفهية والحكي", sw: "Sanaa Simulizi", af: "Mondelinge Kuns", mg: "Lovantsofina am-bava", ti: "ቃላዊ ስነ-ጥበብ", so: "Suugaanta Afka", am: "የቃል ጥበብ እና ተረት" },
  "Édition et objet livre": { fr: "Édition et objet livre", en: "Publishing & Book Arts", pt: "Edição e Artes do Livro", es: "Edición y Artes del Libro", ar: "النشر وفنون الكتاب", sw: "Uchapishaji na Sanaa ya Vitabu", af: "Uitgewery en Boekkunste", mg: "Fanontana sy Boky kanto", ti: "ሕትመትን ስነ-ጥበብ መጽሓፍን", so: "Daabacaadda iyo Fanka Buugga", am: "ህትመት እና የመጽሐፍ ጥበባት" },
  "Écriture, direction et production": { fr: "Écriture, direction et production", en: "Writing, Direction & Production", pt: "Escrita, Realização e Produção", es: "Guion, Dirección y Producción", ar: "الكتابة والإخراج والإنتاج", sw: "Uandishi, Uongozaji na Uzalishaji", af: "Skryf, Regie en Produksie", mg: "Soratra, Fitantanana ary Famokarana", ti: "ጽሕፈት፡ ምምራሕን ፍርያትን", so: "Qorista, Hagidda iyo Wax-soo-saarka", am: "ጽሑፍ፣ ዳይሬክሽን እና ፕሮዳክሽን" },
  "Image et tournage": { fr: "Image et tournage", en: "Cinematography & Filming", pt: "Imagem e Rodagem", es: "Imagen y Rodaje", ar: "التصوير السينمائي", sw: "Upigaji Picha na Filamu", af: "Kinematografie en Verfilming", mg: "Sary sy Fakana horonan-tsary", ti: "ምስልን ቀረጻን", so: "Duubista iyo Sawirka", am: "ሲኒማቶግራፊ እና ቀረጻ" },
  "Décor, jeu et postproduction": { fr: "Décor, jeu et postproduction", en: "Set, Acting & Post-production", pt: "Cenário, Interpretação e Pós-produção", es: "Decorado, Actuación y Posproducción", ar: "الديكور والتمثيل وما بعد الإنتاج", sw: "Mandhari, Uigizaji na Uhariri", af: "Stel, Spel en Naproduksie", mg: "Haingo, Fisehoana sy Fanamboarana farany", ti: "መድረኽ፡ ምውሳእን ድሕሪ-ምፍራይን", so: "Deegaanka, Jilitaanka iyo Tafatirka", am: "ዲኮር፣ ትወና እና ድህረ-ዝግጅት" },
  "Animation": { fr: "Animation", en: "Animation", pt: "Animação", es: "Animación", ar: "الرسوم المتحركة", sw: "Uhuishaji", af: "Animasie", mg: "Sarimiaina", ti: "ኣኒሜሽን", so: "Sawir-dhaqaaqa", am: "አኒሜሽን" },
  "Image numérique": { fr: "Image numérique", en: "Digital Imagery & VFX", pt: "Imagem Digital e VFX", es: "Imagen Digital y VFX", ar: "الصور الرقمية والمؤثرات", sw: "Picha za Kidijitali na VFX", af: "Digitale Beelde en VFX", mg: "Sary nomerika", ti: "ዲጂታላዊ ምስሊ", so: "Muuqaalka Dijitaalka iyo VFX", am: "ዲጂታል ምስል እና VFX" },
  "Contenus audio": { fr: "Contenus audio", en: "Audio Content", pt: "Conteúdos Áudio", es: "Contenidos de Audio", ar: "المحتوى الصوتي", sw: "Maudhui ya Sauti", af: "Klankinhoud", mg: "Votoatiny audio", ti: "ትሕዝቶ ኦድዮ", so: "Nuxurka Codka", am: "የድምፅ ይዘት" },
  "Fabrication": { fr: "Fabrication", en: "Audio Production", pt: "Produção Áudio", es: "Producción de Audio", ar: "الإنتاج الصوتي", sw: "Uzalishaji wa Sauti", af: "Klankproduksie", mg: "Famokarana audio", ti: "ምፍራይ ኦድዮ", so: "Wax-soo-saarka Codka", am: "የድምፅ ዝግጅት" },
  "Écriture et conception": { fr: "Écriture et conception", en: "Writing & Game Design", pt: "Escrita e Design de Jogos", es: "Escritura y Diseño de Juegos", ar: "الكتابة وتصميم الألعاب", sw: "Uandishi na Ubuni wa Michezo", af: "Skryf en Spelontwerp", mg: "Soratra sy Famolavolana lalao", ti: "ጽሕፈትን ዲዛይን ጸወታን", so: "Qorista iyo Naqshadeynta Ciyaarta", am: "የጨዋታ ጽሑፍ እና ዲዛይን" },
  "Arts du jeu": { fr: "Arts du jeu", en: "Game Art & Audio", pt: "Artes de Jogo", es: "Artes del Juego", ar: "فنون الألعاب والصوت", sw: "Sanaa ya Michezo", af: "Spelkuns en Klank", mg: "Zavakanto amin'ny lalao", ti: "ስነ-ጥበብ ጸወታ", so: "Farshaxanka Ciyaarta", am: "የጨዋታ ጥበብ እና ድምፅ" },
  "Immersion": { fr: "Immersion", en: "Immersive Experiences", pt: "Experiências Imersivas", es: "Experiencias Inmersivas", ar: "التجارب الغامرة", sw: "Uzoefu wa Kuzama", af: "Meeslepende Ervarings", mg: "Zavakanto interactive", ti: "ምስትምቓር ተመኩሮ", so: "Khibradaha Dhex-galka", am: "ኢመርሲቭ ልምዶች" },
  "Identité visuelle": { fr: "Identité visuelle", en: "Visual Identity", pt: "Identidade Visual", es: "Identidad Visual", ar: "الهوية البصرية", sw: "Utambulisho wa Kuona", af: "Visuele Identiteit", mg: "Endrika famantarana", ti: "ምስላዊ መንነት", so: "Aqoonsiga Muuqaalka", am: "የእይታ ማንነት" },
  "Communication": { fr: "Communication", en: "Creative Communication", pt: "Comunicação Criativa", es: "Comunicación Creativa", ar: "الاتصال الإبداعي", sw: "Mawasiliano ya Ubunifu", af: "Kreatiewe Kommunikasie", mg: "Serasera", ti: "ርክብ", so: "Isgaarsiinta", am: "የፈጠራ ኮሙኒኬሽን" },
  "Écrans et mouvement": { fr: "Écrans et mouvement", en: "Screens & Motion", pt: "Ecrãs e Movimento", es: "Pantallas y Movimiento", ar: "الشاشات والحركة", sw: "Skrini na Mwendo", af: "Skerms en Beweging", mg: "Ecran sy Fihetsika", ti: "ስክሪንን ምንቅስቓስን", so: "Shaashadaha iyo Dhaqdhaqaaqa", am: "ስክሪኖች እና እንቅስቃሴ" },
  "Objet": { fr: "Objet", en: "Object Design", pt: "Design de Objeto", es: "Diseño de Objeto", ar: "تصميم المنتجات", sw: "Ubuni wa Vitu", af: "Voorwerpontwerp", mg: "Zavatra", ti: "ዲዛይን ኣቕሓ", so: "Naqshadeynta Shayga", am: "የቁሳቁስ ዲዛይን" },
  "Mode": { fr: "Mode", en: "Fashion & Apparel", pt: "Moda e Vestuário", es: "Moda y Vestuario", ar: "الموضة والأزياء", sw: "Mitindo na Mavazi", af: "Mode en Kleding", mg: "Lamaody", ti: "ፋሽንን ክዳንን", so: "Dharka iyo Moodada", am: "ፋሽን እና አልባሳት" },
  "Beauté de spectacle": { fr: "Beauté de spectacle", en: "Stage Beauty & SFX Makeup", pt: "Beleza Cénica e Efeitos", es: "Belleza Escénica y Maquillaje SFX", ar: "تجميل العروض والمؤثرات", sw: "Urembo wa Jukwaani", af: "Verhoogskoonheid en Grimering", mg: "Haingo an-tsehatra", ti: "ጽባቐ መድረኽ", so: "Qurxinta Masraxa", am: "የመድረክ ውበት እና ሜካፕ" },
  "Espaces": { fr: "Espaces", en: "Spaces & Landscape", pt: "Espaços e Paisagem", es: "Espacios y Paisaje", ar: "الفضاءات والمناظر", sw: "Maeneo na Mandhari", af: "Ruimtes en Landskap", mg: "Toerana sy Tontolo", ti: "ቦታታትን መልክዕ መሬትን", so: "Goobaha iyo Deegaanka", am: "ቦታዎች እና መልክዓ ምድር" },
  "Événements et expositions": { fr: "Événements et expositions", en: "Events & Exhibitions", pt: "Eventos e Exposições", es: "Eventos y Exposiciones", ar: "الفعاليات والمعارض", sw: "Matukio na Maonyesho", af: "Gebeurtenisse en Uitstallings", mg: "Hetsika sy Fampirantiana", ti: "ፍጻሜታትን ምርኢታትን", so: "Dhacdooyinka iyo Bandhigyada", am: "ዝግጅቶች እና ኤግዚቢሽኖች" },
  "Patrimoine vivant": { fr: "Patrimoine vivant", en: "Living Heritage", pt: "Património Vivo", es: "Patrimonio Vivo", ar: "التراث الحي", sw: "Urithi Hai", af: "Lewende Erfenis", mg: "Vakoka velona", ti: "ህያው ውርሻ", so: "Dhaxalka Nool", am: "ሕያው ቅርስ" },
  "Fêtes et expressions collectives": { fr: "Fêtes et expressions collectives", en: "Festivals & Collective Expressions", pt: "Festas e Expressões Coletivas", es: "Fiestas y Expresiones Colectivas", ar: "الاحتفالات والتعبيرات الجماعية", sw: "Sherehe na Tamaduni za Pamoja", af: "Feeste en Kollektiewe Uitdrukking", mg: "Fety sy Fomba iombonana", ti: "በዓላትን ሓባራዊ መግለጺታትን", so: "Ciidaha iyo Muujinta Wadajirka ah", am: "በዓላት እና የጋራ መግለጫዎች" },
  "Conservation": { fr: "Conservation", en: "Conservation & Archives", pt: "Conservação e Arquivos", es: "Conservación y Archivos", ar: "الحفظ والأرشفة", sw: "Uhifadhi na Nyaraka", af: "Bewaring en Argiewe", mg: "Fitehirizana sy Arsiva", ti: "ምዕቃብን መዛግብትን", so: "Ilaalinta iyo Kaydinta", am: "ጥበቃ እና መዛግብት" },
  "Création culinaire": { fr: "Création culinaire", en: "Culinary Creation", pt: "Criação Culinária", es: "Creación Culinaria", ar: "الإبداع في الطهي", sw: "Ubunifu wa Mapishi", af: "Kulinêre Skepping", mg: "Famoronana sakafo kanto", ti: "ፈጠራ ምግቢ", so: "Hal-abuurka Cuntada", am: "የምግብ ጥበብ ፈጠራ" },
  "Composition florale": { fr: "Composition florale", en: "Floral Design", pt: "Arte Floral", es: "Diseño Floral", ar: "تنسيق الزهور", sw: "Ubuni wa Maua", af: "Blomontwerp", mg: "Haingo voninkazo", ti: "ዲዛይን ዕምባባ", so: "Naqshadeynta Ubaxa", am: "የአበባ ዲዛይን" },
  "Arts éphémères": { fr: "Arts éphémères", en: "Ephemeral Arts", pt: "Artes Efémeras", es: "Artes Efímeras", ar: "الفنون العابرة", sw: "Sanaa za Muda", af: "Verganklike Kunste", mg: "Zavakanto mandalo", ti: "ግዜያዊ ስነ-ጥበብ", so: "Fanka Ku-meel-gaarka ah", am: "ጊዜያዊ ጥበባት" },
  "Programmation et diffusion": { fr: "Programmation et diffusion", en: "Programming & Distribution", pt: "Programação e Difusão", es: "Programación y Difusión", ar: "البرمجة والتوزيع", sw: "Upangaji na Usambazaji", af: "Programmering en Verspreiding", mg: "Fandaharana sy Fizarana", ti: "መደብን ዝርግሐን", so: "Barnaamijyada iyo Qaybinta", am: "ፕሮግራሚንግ እና ስርጭት" },
  "Production et administration": { fr: "Production et administration", en: "Production & Administration", pt: "Produção e Administração", es: "Producción y Administración", ar: "الإنتاج والإدارة", sw: "Uzalishaji na Utawala", af: "Produksie en Administrasie", mg: "Famokarana sy Fitantanana", ti: "ፍርያትን ምምሕዳርን", so: "Wax-soo-saarka iyo Maamulka", am: "ፕሮዳክሽን እና አስተዳደር" },
  "Médiation, recherche et enseignement": { fr: "Médiation, recherche et enseignement", en: "Mediation, Research & Teaching", pt: "Mediação, Investigação e Ensino", es: "Mediación, Investigación y Enseñanza", ar: "الوساطة والبحث والتعليم", sw: "Upatanishi, Utafiti na Ufundishaji", af: "Bemiddeling, Navorsing en Onderrig", mg: "Fanelanelanana, Fikarohana ary Fampianarana", ti: "ምስምማዕ፡ ምርምርን ምምሃርን", so: "Dhexdhexaadinta, Cilmi-baarista iyo Waxbarista", am: "ማስታረቅ፣ ምርምር እና ማስተማር" }
};

export const STRUCTURE_TYPE_TRANSLATIONS = {
  "Entreprise": {
    fr: "Entreprise", en: "Company", pt: "Empresa", es: "Empresa", ar: "شركة",
    sw: "Kampuni", af: "Maatskappy", mg: "Orinasa", ti: "ትካል ንግዲ", so: "Shirkad", am: "ኩባንያ"
  },
  "Association": {
    fr: "Association", en: "Association", pt: "Associação", es: "Asociación", ar: "جمعية",
    sw: "Chama", af: "Vereniging", mg: "Fikambanana", ti: "ማሕበር", so: "Urur", am: "ማህበር"
  },
  "ONG": {
    fr: "ONG", en: "NGO", pt: "ONG", es: "ONG", ar: "منظمة غير حكومية",
    sw: "NGO", af: "NRO", mg: "ONG", ti: "ዘይመንግስታዊ ትካል", so: "Hay'ad Aan Dawli Ahayn", am: "መንግስታዊ ያልሆነ ድርጅት"
  },
  "Media": {
    fr: "Média", en: "Media", pt: "Média", es: "Medios", ar: "إعلام",
    sw: "Vyombo vya Habari", af: "Media", mg: "Fampahalalana", ti: "ሜድያ", so: "Warbaahin", am: "ሚዲያ"
  }
};

export const PROFILE_TAG_TRANSLATIONS = {
  "artist": {
    fr: "Artiste", en: "Artist", pt: "Artista", es: "Artista", ar: "فنان",
    sw: "Msanii", af: "Kunstenaar", mg: "Mpanakanto", ti: "ስነ-ጥበባዊ", so: "Farshaxan", am: "አርቲስት"
  },
  "professional": {
    fr: "Professionnel", en: "Professional", pt: "Profissional", es: "Profesional", ar: "محترف",
    sw: "Mtaalamu", af: "Professioneel", mg: "Matihanina", ti: "ሞያዊ", so: "Xirfadle", am: "ባለሙያ"
  },
  "media": {
    fr: "Média", en: "Media", pt: "Média", es: "Medios", ar: "إعلام",
    sw: "Vyombo vya Habari", af: "Media", mg: "Haino aman-jery", ti: "ሚድያ", so: "Warbaahin", am: "ሚዲያ"
  }
};

export const ROLE_TRANSLATIONS = {
  "personne_physique": {
    fr: "Personne physique", en: "Individual", pt: "Pessoa singular", es: "Persona física", ar: "فرد",
    sw: "Mtu Binafsi", af: "Individu", mg: "Olona tsotra", ti: "ውልቀ ሰብ", so: "Shakhsi", am: "ግለሰብ"
  },
  "personne_morale": {
    fr: "Personne morale", en: "Organization", pt: "Pessoa coletiva", es: "Persona jurídica", ar: "مؤسسة / شركة",
    sw: "Shirika", af: "Organisasie", mg: "Fikambanana / Orinasa", ti: "ትካል", so: "Hay'ad", am: "ድርጅት"
  },
  "partenaire": {
    fr: "Partenaire", en: "Partner", pt: "Parceiro", es: "Socio", ar: "شريك",
    sw: "Mshirika", af: "Vennoot", mg: "Mpiara-miombon'antoka", ti: "መሻርኽቲ", so: "Lammaane", am: "አጋር"
  },
  "visitor": {
    fr: "Visiteur", en: "Visitor", pt: "Visitante", es: "Visitante", ar: "زائر",
    sw: "Mgeni", af: "Besoeker", mg: "Mpitsidika", ti: "በጻሒ", so: "Booqde", am: "ጎብኚ"
  },
  "admin": {
    fr: "Administrateur", en: "Administrator", pt: "Administrador", es: "Administrador", ar: "مدير",
    sw: "Msimamizi", af: "Administrateur", mg: "Mpandrindra", ti: "ኣመሓዳሪ", so: "Maamule", am: "አስተዳዳሪ"
  }
};
