import type {
  Destination,
  DestinationCategoryId,
  DestinationType,
} from '../../types/domain';

type Region = Destination['region'];

type CatalogTuple = [
  name: string,
  state: string,
  district: string,
  city: string,
  region: Region,
  category: DestinationCategoryId,
  type: DestinationType,
  lat: number,
  lng: number,
  bestSeason: string,
  shortDescription: string,
  tags: string[],
  popularity?: number,
  hiddenGem?: boolean,
  sourceLabel?: string,
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function buildEntry(t: CatalogTuple): Destination {
  const [
    name,
    state,
    district,
    city,
    region,
    category,
    type,
    latitude,
    longitude,
    bestSeason,
    shortDescription,
    tags,
    popularityScore = 76,
    isHiddenGem = false,
    sourceLabel = 'Incredible India / State Tourism Portal',
  ] = t;
  const slug = slugify(name);
  return {
    id: slug,
    slug,
    name,
    country: 'India',
    state,
    district,
    city,
    region,
    category,
    type,
    shortDescription,
    description: `${shortDescription} Located in ${city}, ${district} district (${state}), this destination is curated for discovery and multi-stop journey planning. Always verify current timings, entry permits, and seasonal advisories on the official tourism portal before travelling.`,
    latitude,
    longitude,
    popularityScore,
    isFeatured: popularityScore >= 92,
    isTrending: popularityScore >= 86,
    isHiddenGem,
    galleryUrls: [],
    attractions: [name, `${city} heritage and local sights`, `${district} scenic corridor`],
    nearbyIds: [],
    travelTips: [
      `Plan outdoor visits during ${bestSeason} for comfortable weather.`,
      'Confirm current entry rules, permits, or booking windows with local authorities before departure.',
    ],
    tags: [...tags, state.toLowerCase(), region.toLowerCase()],
    visitingInfo: {
      bestSeason,
      idealDuration: category === 'mountains-valleys' || category === 'hill-stations' ? '2–3 days' : 'Half to full day',
      openingNote: 'Check official tourism or local management portal for current hours and closure days.',
      entryFeeNote: 'Entry/permit fees vary by category and season; verify officially prior to visiting.',
      officialSourceLabel: sourceLabel,
      officialSourceUrl: 'https://www.incredibleindia.gov.in/',
    },
    verificationStatus: 'verified-overview',
    sourceName: sourceLabel,
  };
}

/**
 * Curated catalog expansion covering ALL 28 Indian states and ALL 8 Union Territories.
 * Combined with the 31 detailed flagship destinations in seedData.ts => 240+ destinations.
 */
const INDIA_EXPANSION_TUPLES: CatalogTuple[] = [
  // ANDHRA PRADESH (additional stops including Hyderabad–Tirupati corridor!)
  ['Kurnool Fort (Konda Reddy Buruju)', 'Andhra Pradesh', 'Kurnool', 'Kurnool', 'South India', 'forts-palaces', 'Heritage', 15.8331, 78.0537, 'October–February', 'Historic circular watchtower bastion at the heart of Kurnool along the Hyderabad–Tirupati route.', ['fort', 'history', 'corridor'], 79, false, 'AP Tourism'],
  ['Ahobilam Temple', 'Andhra Pradesh', 'Nandyal', 'Ahobilam', 'South India', 'temples-spiritual', 'Spiritual', 15.1375, 78.6788, 'October–February', 'Sacred Nallamala forest pilgrimage complex revered for the nine shrines of Lord Narasimha.', ['temple', 'narasimha', 'forest', 'corridor'], 84, false, 'AP Tourism'],
  ['Belum Caves', 'Andhra Pradesh', 'Nandyal', 'Belum', 'South India', 'hidden-gems', 'Nature', 15.1023, 78.1116, 'October–March', 'Extensive limestone cave network with underground chambers and stalactite passages.', ['caves', 'geology', 'hidden gem'], 81, true, 'AP Tourism'],
  ['Lepakshi Veerabhadra Temple', 'Andhra Pradesh', 'Sri Sathya Sai', 'Lepakshi', 'South India', 'temples-spiritual', 'Heritage', 13.8042, 77.6095, 'October–March', 'Vijayanagara-era temple noted for its hanging pillar, fresco ceilings, and monolithic Nandi.', ['vijayanagara', 'temple', 'art'], 87, false, 'ASI / AP Tourism'],
  ['Kanaka Durga Temple', 'Andhra Pradesh', 'NTR', 'Vijayawada', 'South India', 'temples-spiritual', 'Spiritual', 16.5151, 80.6061, 'October–March', 'Revered hilltop temple overlooking the Krishna River and Prakasam Barrage.', ['temple', 'river', 'vijayawada'], 88, false, 'AP Tourism'],
  ['Rishikonda Beach', 'Andhra Pradesh', 'Visakhapatnam', 'Visakhapatnam', 'South India', 'beaches-islands', 'Coastal', 17.7825, 83.3853, 'October–March', 'Golden bay framed by Eastern Ghats hills along Visakhapatnam’s scenic coast.', ['beach', 'bay', 'vizag'], 83, false, 'AP Tourism'],
  ['Lambasingi', 'Andhra Pradesh', 'Alluri Sitharama Raju', 'Lambasingi', 'South India', 'hill-stations', 'Nature', 17.8191, 82.4955, 'November–February', 'Misty high-altitude village in the Eastern Ghats famous for cool winter mornings.', ['hills', 'mist', 'hidden gem'], 79, true, 'AP Tourism'],
  ['Talakona Waterfall', 'Andhra Pradesh', 'Tirupati', 'Nerabailu', 'South India', 'waterfalls', 'Nature', 13.8124, 79.2179, 'September–February', 'Highest waterfall in Andhra Pradesh tucked inside Sri Venkateswara National Park near Tirupati.', ['waterfall', 'tirupati', 'forest'], 80, false, 'AP Tourism'],
  ['Chandragiri Fort', 'Andhra Pradesh', 'Tirupati', 'Chandragiri', 'South India', 'forts-palaces', 'Heritage', 13.5844, 79.3177, 'October–March', '11th-century citadel with Indo-Saracenic Raja and Rani Mahal palaces just outside Tirupati.', ['fort', 'tirupati', 'palace'], 78, false, 'ASI / AP Tourism'],
  ['Sri Kalahasti Temple', 'Andhra Pradesh', 'Tirupati', 'Srikalahasti', 'South India', 'temples-spiritual', 'Spiritual', 13.7498, 79.6982, 'October–March', 'Ancient Shiva temple near Tirupati representing the element of wind (Vayu Linga).', ['temple', 'tirupati', 'shiva'], 86, false, 'AP Tourism'],
  ['Kanipakam Vinayaka Temple', 'Andhra Pradesh', 'Chittoor', 'Kanipakam', 'South India', 'temples-spiritual', 'Spiritual', 13.2852, 79.0439, 'September–March', 'Celebrated Ganesha shrine in Chittoor district frequently combined with Tirupati pilgrimages.', ['temple', 'ganesha', 'pilgrimage'], 79, false, 'AP Tourism'],
  ['Papikondalu', 'Andhra Pradesh', 'Alluri Sitharama Raju', 'Rajahmundry', 'South India', 'lakes-rivers', 'Nature', 17.4608, 81.4733, 'October–February', 'Dramatic forested river gorge along the Godavari explored by scenic boat cruises.', ['river', 'gorge', 'boat'], 82, false, 'AP Tourism'],
  ['Horsley Hills', 'Andhra Pradesh', 'Annamayya', 'Madanapalle', 'South India', 'hill-stations', 'Nature', 13.6606, 78.3976, 'September–March', 'Quiet eucalyptus-lined hill plateau offering sunset viewpoints near the Karnataka border.', ['hills', 'plateau', 'views'], 76, true, 'AP Tourism'],

  // TELANGANA
  ['Yadagirigutta Temple', 'Telangana', 'Yadadri Bhuvanagiri', 'Yadagirigutta', 'South India', 'temples-spiritual', 'Spiritual', 17.5892, 78.9445, 'October–March', 'Grand reconstructed hilltop Narasimha temple carved in black Krishna Shila stone.', ['temple', 'narasimha', 'architecture'], 88, false, 'Telangana Tourism'],
  ['Warangal Fort', 'Telangana', 'Warangal', 'Warangal', 'South India', 'forts-palaces', 'Heritage', 17.9562, 79.6152, 'October–March', 'Kakatiya-era citadel celebrated for its carved stone Torana gateways.', ['fort', 'kakatiya', 'heritage'], 82, false, 'ASI / Telangana Tourism'],
  ['Thousand Pillar Temple', 'Telangana', 'Hanamkonda', 'Warangal', 'South India', 'temples-spiritual', 'Heritage', 18.0038, 79.5747, 'October–March', 'Star-shaped 12th-century Kakatiya shrine dedicated to Shiva, Vishnu, and Surya.', ['temple', 'kakatiya', 'sculpture'], 81, false, 'Telangana Tourism'],
  ['Nagarjuna Sagar Dam', 'Telangana', 'Nalgonda', 'Nagarjuna Sagar', 'South India', 'lakes-rivers', 'Nature', 16.5761, 79.3125, 'September–February', 'Massive masonry dam on the Krishna River with boat access to Nagarjunakonda island museum.', ['dam', 'river', 'museum'], 80, false, 'Telangana Tourism'],
  ['Ananthagiri Hills', 'Telangana', 'Vikarabad', 'Vikarabad', 'South India', 'hill-stations', 'Nature', 17.3119, 77.8685, 'August–February', 'Wooded Eastern Ghats escape near Hyderabad with coffee trails and sunrise viewpoints.', ['hills', 'trekking', 'weekend'], 78, true, 'Telangana Tourism'],
  ['Kuntala Waterfall', 'Telangana', 'Adilabad', 'Neredigonda', 'South India', 'waterfalls', 'Nature', 19.2869, 78.5037, 'August–December', 'Tallest waterfall in Telangana cascading through rocky Sahyadri woodland.', ['waterfall', 'monsoon', 'nature'], 77, true, 'Telangana Tourism'],
  ['Salar Jung Museum', 'Telangana', 'Hyderabad', 'Hyderabad', 'South India', 'museums', 'Heritage', 17.3714, 78.4804, 'Year-round', 'One of India’s premier art museums displaying global antiques, textiles, and the Musical Clock.', ['museum', 'art', 'hyderabad'], 85, false, 'Telangana Tourism'],
  ['Laad Bazaar', 'Telangana', 'Hyderabad', 'Hyderabad', 'South India', 'shopping', 'Urban', 17.3611, 78.4731, 'October–March', 'Centuries-old market flanking Charminar known for lac bangles, pearls, and bridal textiles.', ['shopping', 'bazaar', 'hyderabad'], 81, false, 'Telangana Tourism'],
  ['Old City Food Street (Charminar)', 'Telangana', 'Hyderabad', 'Hyderabad', 'South India', 'food-streets', 'Leisure', 17.3629, 78.4754, 'October–March', 'Historic culinary lane around Charminar famed for Hyderabadi biryani, Irani chai, and desserts.', ['food', 'biryani', 'hyderabad'], 84, false, 'Telangana Tourism'],

  // ARUNACHAL PRADESH
  ['Tawang Monastery', 'Arunachal Pradesh', 'Tawang', 'Tawang', 'Northeast India', 'temples-spiritual', 'Spiritual', 27.5861, 91.8579, 'March–October', 'India’s largest Buddhist monastery perched high in the Eastern Himalayas above Tawang valley.', ['monastery', 'himalayas', 'buddhist'], 91, false, 'Arunachal Tourism'],
  ['Sela Pass', 'Arunachal Pradesh', 'Tawang', 'Sela', 'Northeast India', 'mountains-valleys', 'Adventure', 27.5039, 92.1046, 'April–October', 'High-altitude Himalayan mountain pass overlooking the turquoise Sela Lake.', ['pass', 'snow', 'mountains'], 85, false, 'Arunachal Tourism'],
  ['Ziro Valley', 'Arunachal Pradesh', 'Lower Subansiri', 'Ziro', 'Northeast India', 'mountains-valleys', 'Nature', 27.5949, 93.8385, 'March–October', 'Emerald terraced rice valley home to the Apatani community and pine-covered hills.', ['valley', 'culture', 'hidden gem'], 84, true, 'Arunachal Tourism'],
  ['Namdapha National Park', 'Arunachal Pradesh', 'Changlang', 'Miao', 'Northeast India', 'wildlife', 'Nature', 27.4926, 96.3958, 'October–April', 'Vast Eastern Himalayan biodiversity reserve ranging from tropical rainforest to alpine peaks.', ['wildlife', 'forest', 'trekking'], 77, true, 'Arunachal Tourism'],
  ['Bomdila Monastery', 'Arunachal Pradesh', 'West Kameng', 'Bomdila', 'Northeast India', 'temples-spiritual', 'Spiritual', 27.2647, 92.4167, 'April–October', 'Serene hillside monastery offering sweeping Himalayan views along the Tawang highway.', ['monastery', 'views', 'hills'], 75, false, 'Arunachal Tourism'],
  ['Mechuka Valley', 'Arunachal Pradesh', 'Shi Yomi', 'Mechuka', 'Northeast India', 'hidden-gems', 'Adventure', 28.5974, 94.1322, 'October–April', 'Remote alpine valley along the Siyom River known for wooden bridges and snow peaks.', ['valley', 'remote', 'hidden gem'], 79, true, 'Arunachal Tourism'],

  // ASSAM
  ['Kaziranga National Park', 'Assam', 'Golaghat', 'Kohora', 'Northeast India', 'wildlife', 'Nature', 26.5775, 93.1711, 'November–April', 'UNESCO World Heritage wetland and grassland sanctuary famed for the one-horned rhinoceros.', ['unesco', 'wildlife', 'safari'], 92, false, 'Assam Tourism'],
  ['Kamakhya Temple', 'Assam', 'Kamrup Metropolitan', 'Guwahati', 'Northeast India', 'temples-spiritual', 'Spiritual', 26.1664, 91.7055, 'October–April', 'Ancient Shakti Peetha perched atop Nilachal Hill overlooking the Brahmaputra River.', ['temple', 'guwahati', 'pilgrimage'], 89, false, 'Assam Tourism'],
  ['Majuli Island', 'Assam', 'Majuli', 'Garamur', 'Northeast India', 'lakes-rivers', 'Heritage', 26.9539, 94.1676, 'October–March', 'One of the world’s largest inhabited river islands known for Vaishnava satras and mask-making.', ['island', 'river', 'culture'], 83, true, 'Assam Tourism'],
  ['Manas National Park', 'Assam', 'Baksa', 'Barpeta Road', 'Northeast India', 'forests-parks', 'Nature', 26.6594, 91.0011, 'November–April', 'UNESCO biosphere reserve at the Himalayan foothills rich in riverine grasslands and birdlife.', ['unesco', 'forest', 'wildlife'], 80, false, 'Assam Tourism'],
  ['Sivasagar Rang Ghar', 'Assam', 'Sivasagar', 'Sivasagar', 'Northeast India', 'historical-monuments', 'Heritage', 26.9885, 94.6238, 'October–March', '18th-century Ahom royal pavilion recognized as one of Asia’s oldest surviving amphitheatres.', ['ahom', 'history', 'monument'], 77, true, 'Assam Tourism'],
  ['Umananda Island', 'Assam', 'Kamrup Metropolitan', 'Guwahati', 'Northeast India', 'temples-spiritual', 'Spiritual', 26.1967, 91.7445, 'October–April', 'Small Brahmaputra river island temple accessible by ferry from central Guwahati.', ['island', 'temple', 'river'], 76, false, 'Assam Tourism'],

  // BIHAR
  ['Mahabodhi Temple (Bodh Gaya)', 'Bihar', 'Gaya', 'Bodh Gaya', 'East India', 'temples-spiritual', 'Spiritual', 24.6961, 84.9914, 'October–March', 'UNESCO World Heritage pilgrimage complex marking the sacred Bodhi tree where Buddha attained enlightenment.', ['unesco', 'buddhist', 'temple'], 93, false, 'Bihar Tourism'],
  ['Nalanda University Ruins', 'Bihar', 'Nalanda', 'Nalanda', 'East India', 'historical-monuments', 'Heritage', 25.1357, 85.4439, 'October–March', 'Archaeological remains of an ancient seat of learning visited by scholars across Asia.', ['unesco', 'history', 'ruins'], 87, false, 'ASI / Bihar Tourism'],
  ['Rajgir Vishwa Shanti Stupa', 'Bihar', 'Nalanda', 'Rajgir', 'East India', 'mountains-valleys', 'Spiritual', 25.0029, 85.4452, 'October–March', 'Hilltop white peace pagoda reached via scenic ropeway above the Rajgir hills.', ['stupa', 'hills', 'buddhist'], 81, false, 'Bihar Tourism'],
  ['Vikramshila Ruins', 'Bihar', 'Bhagalpur', 'Antichak', 'East India', 'hidden-gems', 'Heritage', 25.3237, 87.2859, 'October–March', 'Quiet brick ruins of a major Pala-dynasty Buddhist monastic university.', ['ruins', 'hidden gem', 'history'], 72, true, 'ASI'],
  ['Patna Sahib Gurudwara', 'Bihar', 'Patna', 'Patna', 'East India', 'temples-spiritual', 'Spiritual', 25.5994, 85.2286, 'October–March', 'Revered Takht Sri Harmandir Sahib marking the birthplace of Guru Gobind Singh Ji.', ['gurudwara', 'patna', 'spiritual'], 82, false, 'Bihar Tourism'],
  ['Bihar Museum', 'Bihar', 'Patna', 'Patna', 'East India', 'museums', 'Heritage', 25.6081, 85.1187, 'Year-round', 'Contemporary museum showcasing Mauryan stone art, Didarganj Yakshi, and regional history.', ['museum', 'art', 'patna'], 80, false, 'Bihar Tourism'],

  // CHHATTISGARH
  ['Chitrakote Falls', 'Chhattisgarh', 'Bastar', 'Jagdalpur', 'Central India', 'waterfalls', 'Nature', 19.2072, 81.7016, 'July–February', 'Broad horseshoe waterfall on the Indravati River set amid Bastar’s red-rock forests.', ['waterfall', 'bastar', 'nature'], 86, false, 'Chhattisgarh Tourism'],
  ['Sirpur Heritage Site', 'Chhattisgarh', 'Mahasamund', 'Sirpur', 'Central India', 'historical-monuments', 'Heritage', 21.3435, 82.1819, 'October–March', 'Ancient riverfront brick temples and excavated Buddhist viharas along the Mahanadi.', ['temples', 'archaeology', 'hidden gem'], 75, true, 'Chhattisgarh Tourism'],
  ['Kanger Valley National Park', 'Chhattisgarh', 'Bastar', 'Jagdalpur', 'Central India', 'forests-parks', 'Nature', 18.8759, 81.9462, 'November–May', 'Dense sal forest reserve housing Tirathgarh Falls and limestone caves like Kutumsar.', ['forest', 'caves', 'waterfall'], 79, false, 'Chhattisgarh Tourism'],
  ['Bhoramdeo Temple', 'Chhattisgarh', 'Kabirdham', 'Kawardha', 'Central India', 'temples-spiritual', 'Heritage', 22.1167, 81.1517, 'October–March', 'Intricately carved 11th-century stone temple nestled inside the Maikal hills.', ['temple', 'sculpture', 'hills'], 76, true, 'Chhattisgarh Tourism'],
  ['Mainpat Plateau', 'Chhattisgarh', 'Surguja', 'Mainpat', 'Central India', 'hill-stations', 'Nature', 22.8159, 83.2856, 'September–March', 'Cool Tibetan-settlement plateau with meadow viewpoints and seasonal waterfalls.', ['plateau', 'hills', 'culture'], 74, true, 'Chhattisgarh Tourism'],

  // GOA (additional)
  ['Dudhsagar Falls', 'Goa', 'South Goa', 'Mollem', 'West India', 'waterfalls', 'Nature', 15.3144, 74.3143, 'October–January', 'Four-tiered milky cascade plunging down the Western Ghats on the Goa–Karnataka border.', ['waterfall', 'railway', 'forest'], 90, false, 'Goa Tourism'],
  ['Basilica of Bom Jesus', 'Goa', 'North Goa', 'Old Goa', 'West India', 'historical-monuments', 'Heritage', 15.5009, 73.9116, 'October–March', 'UNESCO-listed baroque church showcasing ornate gilded altars in historic Old Goa.', ['unesco', 'church', 'old goa'], 87, false, 'Goa Tourism'],
  ['Palolem Beach', 'Goa', 'South Goa', 'Canacona', 'West India', 'beaches-islands', 'Coastal', 15.01, 74.0232, 'November–March', 'Calm crescent bay in South Goa sheltered by wooded headlands and gentle surf.', ['beach', 'kayaking', 'south goa'], 88, false, 'Goa Tourism'],
  ['Chapora Fort', 'Goa', 'North Goa', 'Vagator', 'West India', 'forts-palaces', 'Coastal', 15.6063, 73.7369, 'October–March', 'Laterite hilltop fort offering panoramic sunset views over Vagator Beach and the Chapora estuary.', ['fort', 'sunset', 'coast'], 83, false, 'Goa Tourism'],
  ['Fontainhas Latin Quarter', 'Goa', 'North Goa', 'Panaji', 'West India', 'attractions', 'Heritage', 15.4968, 73.8313, 'October–March', 'Heritage hillside neighbourhood known for pastel Portuguese-era villas and art cafes.', ['heritage', 'architecture', 'panaji'], 81, false, 'Goa Tourism'],

  // GUJARAT
  ['Statue of Unity', 'Gujarat', 'Narmada', 'Kevadia', 'West India', 'attractions', 'Heritage', 21.838, 73.7191, 'October–February', 'World’s tallest statue standing beside the Narmada River with viewing gallery and valley gardens.', ['landmark', 'museum', 'narmada'], 94, false, 'Gujarat Tourism'],
  ['Rann of Kutch', 'Gujarat', 'Kutch', 'Dhordo', 'West India', 'mountains-valleys', 'Nature', 23.7337, 69.8597, 'November–February', 'Expansive seasonal white salt desert renowned for moonlit landscapes and Kutch crafts.', ['desert', 'salt flat', 'festival'], 93, false, 'Gujarat Tourism'],
  ['Somnath Temple', 'Gujarat', 'Gir Somnath', 'Prabhas Patan', 'West India', 'temples-spiritual', 'Spiritual', 20.888, 70.4012, 'October–March', 'Iconic coastal Jyotirlinga temple rebuilt in Chalukya style facing the Arabian Sea.', ['temple', 'jyotirlinga', 'coast'], 91, false, 'Gujarat Tourism'],
  ['Gir National Park', 'Gujarat', 'Junagadh', 'Sasan Gir', 'West India', 'wildlife', 'Nature', 21.1243, 70.8242, 'December–March', 'Only natural habitat of the Asiatic lion featuring dry deciduous safari routes.', ['lion', 'safari', 'wildlife'], 90, false, 'Gujarat Tourism'],
  ['Rani ki Vav', 'Gujarat', 'Patan', 'Patan', 'West India', 'historical-monuments', 'Heritage', 23.8589, 72.1016, 'October–March', 'UNESCO stepwell celebrated as an inverted temple with hundreds of intricate stone sculptures.', ['unesco', 'stepwell', 'architecture'], 86, false, 'ASI / Gujarat Tourism'],
  ['Dwarkadhish Temple', 'Gujarat', 'Devbhumi Dwarka', 'Dwarka', 'West India', 'temples-spiritual', 'Spiritual', 22.2376, 68.9675, 'October–March', 'Historic five-storey sandstone spire central to the Char Dham pilgrimage tradition.', ['temple', 'char dham', 'coast'], 88, false, 'Gujarat Tourism'],
  ['Manek Chowk Food Market', 'Gujarat', 'Ahmedabad', 'Ahmedabad', 'West India', 'food-streets', 'Leisure', 23.0226, 72.5898, 'October–March', 'Bustling heritage square transforming from jewellery market by day to night street-food hub.', ['food', 'night market', 'ahmedabad'], 82, false, 'Gujarat Tourism'],
  ['Sabarmati Ashram', 'Gujarat', 'Ahmedabad', 'Ahmedabad', 'West India', 'museums', 'Heritage', 23.0608, 72.5809, 'October–March', 'Tranquil riverfront residence and archive preserving Mahatma Gandhi’s legacy.', ['history', 'museum', 'ahmedabad'], 85, false, 'Gujarat Tourism'],

  // HARYANA
  ['Kurukshetra Brahma Sarovar', 'Haryana', 'Kurukshetra', 'Kurukshetra', 'North India', 'temples-spiritual', 'Spiritual', 29.9634, 76.8278, 'October–March', 'Vast historic sacred water tank associated with the Mahabharata and annual Gita Mahotsav.', ['lake', 'spiritual', 'history'], 82, false, 'Haryana Tourism'],
  ['Sultanpur National Park', 'Haryana', 'Gurugram', 'Farrukhnagar', 'North India', 'wildlife', 'Nature', 28.4631, 76.8902, 'November–February', 'Compact wetland bird sanctuary welcoming hundreds of migratory species each winter.', ['birding', 'wetland', 'wildlife'], 78, false, 'Haryana Tourism'],
  ['Pinjore Gardens (Yadavindra)', 'Haryana', 'Panchkula', 'Pinjore', 'North India', 'attractions', 'Heritage', 30.7936, 76.9154, 'October–March', '17th-century terraced Mughal-style garden complex on the approach to the Shivalik hills.', ['gardens', 'mughal', 'heritage'], 79, false, 'Haryana Tourism'],
  ['Morni Hills', 'Haryana', 'Panchkula', 'Morni', 'North India', 'hill-stations', 'Nature', 30.6901, 77.0811, 'September–March', 'Peaceful Shivalik hill retreat with pine forests and the Tikkar Taal twin lakes.', ['hills', 'lake', 'weekend'], 74, true, 'Haryana Tourism'],

  // HIMACHAL PRADESH
  ['Manali & Solang Valley', 'Himachal Pradesh', 'Kullu', 'Manali', 'North India', 'mountains-valleys', 'Adventure', 32.2396, 77.1887, 'March–June, Oct–Feb', 'Alpine valley gateway offering snow sports, cedar groves, and Himalayan passes.', ['mountains', 'adventure', 'snow'], 94, false, 'Himachal Tourism'],
  ['Shimla Mall Road & Ridge', 'Himachal Pradesh', 'Shimla', 'Shimla', 'North India', 'hill-stations', 'Leisure', 31.1048, 77.1734, 'March–June, Dec–Jan', 'Classic Himalayan hill station promenade backed by neo-Gothic architecture and cedar ridges.', ['hills', 'heritage', 'shopping'], 91, false, 'Himachal Tourism'],
  ['Spiti Valley (Key Monastery)', 'Himachal Pradesh', 'Lahaul and Spiti', 'Kaza', 'North India', 'mountains-valleys', 'Adventure', 32.2977, 78.0124, 'June–September', 'High-altitude cold desert valley dotted with dramatic cliffside Buddhist monasteries.', ['spiti', 'monastery', 'road trip'], 90, false, 'Himachal Tourism'],
  ['Dharamshala & McLeod Ganj', 'Himachal Pradesh', 'Kangra', 'Dharamshala', 'North India', 'hill-stations', 'Spiritual', 32.2426, 76.3213, 'March–June, Sep–Nov', 'Pine-fringed Himalayan hillside town known for Tibetan culture, monasteries, and Triund trek.', ['mountains', 'monastery', 'trek'], 88, false, 'Himachal Tourism'],
  ['Jibhi & Tirthan Valley', 'Himachal Pradesh', 'Kullu', 'Jibhi', 'North India', 'hidden-gems', 'Nature', 31.6345, 77.3489, 'March–June, Sep–Nov', 'Quiet wooden-cottage valley bordering the Great Himalayan National Park.', ['valley', 'hidden gem', 'rivers'], 82, true, 'Himachal Tourism'],
  ['Khajjiar Meadow', 'Himachal Pradesh', 'Chamba', 'Khajjiar', 'North India', 'hill-stations', 'Nature', 32.5558, 76.0656, 'March–June, Oct–Nov', 'Saucer-shaped alpine glade ringed by tall deodar forests and a small lake.', ['meadow', 'hills', 'nature'], 83, false, 'Himachal Tourism'],
  ['Kasol & Parvati Valley', 'Himachal Pradesh', 'Kullu', 'Kasol', 'North India', 'adventure', 'Nature', 32.0099, 77.315, 'March–June, Sep–Nov', 'River-valley village serving as a base for Kheerganga and Tosh Himalayan hikes.', ['valley', 'trek', 'river'], 84, false, 'Himachal Tourism'],

  // JHARKHAND
  ['Hundru Falls', 'Jharkhand', 'Ranchi', 'Ranchi', 'East India', 'waterfalls', 'Nature', 23.4508, 85.6694, 'July–February', 'Dramatic cascade on the Subarnarekha River plunging over rocky sandstone ledges.', ['waterfall', 'ranchi', 'nature'], 81, false, 'Jharkhand Tourism'],
  ['Netarhat', 'Jharkhand', 'Latehar', 'Netarhat', 'East India', 'hill-stations', 'Nature', 23.4819, 84.267, 'October–March', 'Forested Chota Nagpur plateau retreat celebrated for sunrise and sunset viewpoints.', ['plateau', 'hills', 'hidden gem'], 77, true, 'Jharkhand Tourism'],
  ['Baidyanath Dham (Deoghar)', 'Jharkhand', 'Deoghar', 'Deoghar', 'East India', 'temples-spiritual', 'Spiritual', 24.4925, 86.7001, 'October–March', 'Major Jyotirlinga pilgrimage town drawing devotees from across eastern India.', ['temple', 'jyotirlinga', 'pilgrimage'], 86, false, 'Jharkhand Tourism'],
  ['Betla National Park', 'Jharkhand', 'Latehar', 'Betla', 'East India', 'wildlife', 'Nature', 23.8869, 84.1912, 'November–April', 'Dense Palamu forest reserve containing historic fort ruins alongside wildlife habitats.', ['forest', 'wildlife', 'safari'], 76, false, 'Jharkhand Tourism'],
  ['Dassam Falls', 'Jharkhand', 'Ranchi', 'Taimara', 'East India', 'waterfalls', 'Nature', 23.1449, 85.4675, 'August–February', 'Ten-stream waterfall on the Kanchi River framed by quiet woodland near Ranchi.', ['waterfall', 'nature', 'weekend'], 75, false, 'Jharkhand Tourism'],

  // KARNATAKA (additional)
  ['Gokarna (Om Beach)', 'Karnataka', 'Uttara Kannada', 'Gokarna', 'South India', 'beaches-islands', 'Coastal', 14.5194, 74.3217, 'October–March', 'Temples and scenic cliff-backed coves along Karnataka’s relaxed Arabian Sea coast.', ['beach', 'temple', 'trek'], 87, false, 'Karnataka Tourism'],
  ['Chikmagalur (Mullayanagiri)', 'Karnataka', 'Chikkamagaluru', 'Chikmagalur', 'South India', 'hill-stations', 'Nature', 13.3909, 75.7213, 'September–March', 'Karnataka’s highest peak rising above misty coffee estates and winding ghat roads.', ['coffee', 'hills', 'trek'], 86, false, 'Karnataka Tourism'],
  ['Badami Cave Temples', 'Karnataka', 'Bagalkot', 'Badami', 'South India', 'historical-monuments', 'Heritage', 15.9182, 75.6765, 'October–March', '6th-century Chalukya rock-cut sandstone cave shrines above Agastya Lake.', ['caves', 'chalukya', 'heritage'], 84, false, 'ASI / Karnataka Tourism'],
  ['Bandipur National Park', 'Karnataka', 'Chamarajanagar', 'Bandipur', 'South India', 'wildlife', 'Nature', 11.6664, 76.6292, 'October–May', 'Nilgiri Biosphere forest reserve along the Mysuru–Ooty highway rich in elephants and deer.', ['safari', 'wildlife', 'forest'], 85, false, 'Karnataka Tourism'],
  ['Murudeshwar Temple', 'Karnataka', 'Uttara Kannada', 'Murudeshwar', 'South India', 'temples-spiritual', 'Coastal', 14.0942, 74.4847, 'October–March', 'Coastal peninsula shrine crowned by a towering Raja Gopuram and monumental Shiva statue.', ['temple', 'coast', 'gopuram'], 86, false, 'Karnataka Tourism'],
  ['Pattadakal Monuments', 'Karnataka', 'Bagalkot', 'Pattadakal', 'South India', 'historical-monuments', 'Heritage', 15.9482, 75.8168, 'October–March', 'UNESCO complex showcasing harmonious Dravidian and Nagara Chalukya temple architecture.', ['unesco', 'temples', 'heritage'], 80, true, 'ASI'],
  ['VV Puram Food Street', 'Karnataka', 'Bengaluru Urban', 'Bengaluru', 'South India', 'food-streets', 'Leisure', 12.9515, 77.5754, 'Year-round', 'Evening culinary stretch in Bengaluru celebrated for traditional dosas, idlis, and regional sweets.', ['food', 'bengaluru', 'vegetarian'], 83, false, 'Karnataka Tourism'],
  ['Wonderla Bengaluru', 'Karnataka', 'Ramanagara', 'Bidadi', 'South India', 'amusement-parks', 'Leisure', 12.8343, 77.401, 'October–May', 'Popular family amusement and water park on the Bengaluru–Mysuru highway.', ['theme park', 'family', 'rides'], 82, false, 'Official Park Portal'],
  ['Dandeli Kali River', 'Karnataka', 'Uttara Kannada', 'Dandeli', 'South India', 'adventure', 'Adventure', 15.2361, 74.6173, 'October–March', 'Western Ghats adventure hub known for forest trails, river rafting, and hornbill sighting.', ['adventure', 'forest', 'river'], 79, false, 'Karnataka Tourism'],
  ['Commercial Street', 'Karnataka', 'Bengaluru Urban', 'Bengaluru', 'South India', 'shopping', 'Urban', 12.9822, 77.6083, 'Year-round', 'Lively shopping avenue offering silks, footwear, handicrafts, and everyday street fashion.', ['shopping', 'bengaluru', 'urban'], 78, false, 'Karnataka Tourism'],

  // KERALA (additional)
  ['Wayanad (Edakkal Caves)', 'Kerala', 'Wayanad', 'Kalpetta', 'South India', 'mountains-valleys', 'Nature', 11.6272, 76.2347, 'October–March', 'Prehistoric rock carvings perched high in forested hills above Wayanad’s spice estates.', ['caves', 'hills', 'history'], 86, false, 'Kerala Tourism'],
  ['Fort Kochi', 'Kerala', 'Ernakulam', 'Kochi', 'South India', 'historical-monuments', 'Coastal', 9.9658, 76.2421, 'October–March', 'Waterfront heritage district famed for Chinese fishing nets, spice warehouses, and art galleries.', ['heritage', 'coast', 'art'], 88, false, 'Kerala Tourism'],
  ['Varkala Cliff Beach', 'Kerala', 'Thiruvananthapuram', 'Varkala', 'South India', 'beaches-islands', 'Coastal', 8.7379, 76.7163, 'October–March', 'Dramatic red laterite cliffs dropping to golden sands and natural hillside springs.', ['beach', 'cliffs', 'sunset'], 87, false, 'Kerala Tourism'],
  ['Periyar Wildlife Sanctuary', 'Kerala', 'Idukki', 'Thekkady', 'South India', 'wildlife', 'Nature', 9.4622, 77.2368, 'October–March', 'Highland forest reserve centred on Periyar Lake known for boat safaris and spice gardens.', ['wildlife', 'lake', 'spice'], 86, false, 'Kerala Tourism'],
  ['Padmanabhaswamy Temple', 'Kerala', 'Thiruvananthapuram', 'Thiruvananthapuram', 'South India', 'temples-spiritual', 'Spiritual', 8.4828, 76.9436, 'October–March', 'Historic Dravidian temple famed for its soaring golden gopuram and stone corridors.', ['temple', 'heritage', 'trivandrum'], 90, false, 'Kerala Tourism'],
  ['Kovalam Beach', 'Kerala', 'Thiruvananthapuram', 'Kovalam', 'South India', 'beaches-islands', 'Coastal', 8.4004, 76.9787, 'October–March', 'Lighthouse crescent beach framed by coconut groves along southern Kerala’s coast.', ['beach', 'lighthouse', 'coast'], 84, false, 'Kerala Tourism'],
  ['Vagamon Meadows', 'Kerala', 'Idukki', 'Vagamon', 'South India', 'hidden-gems', 'Nature', 9.6862, 76.9052, 'September–March', 'Rolling green pine forests and quiet grass hills overlooking the Western Ghats.', ['meadows', 'hills', 'hidden gem'], 79, true, 'Kerala Tourism'],
  ['Bekal Fort', 'Kerala', 'Kasaragod', 'Bekal', 'South India', 'forts-palaces', 'Coastal', 12.3931, 75.0334, 'October–March', 'Sweeping 17th-century keyhole-shaped coastal fort projecting into the Arabian Sea.', ['fort', 'coast', 'kerala'], 81, false, 'Kerala Tourism'],

  // MADHYA PRADESH
  ['Khajuraho Group of Monuments', 'Madhya Pradesh', 'Chhatarpur', 'Khajuraho', 'Central India', 'historical-monuments', 'Heritage', 24.8318, 79.9199, 'October–March', 'UNESCO Chandela sandstone temples celebrated for refined Nagara spires and sculptural artistry.', ['unesco', 'temples', 'sculpture'], 91, false, 'ASI / MP Tourism'],
  ['Sanchi Stupa', 'Madhya Pradesh', 'Raisen', 'Sanchi', 'Central India', 'historical-monuments', 'Heritage', 23.4793, 77.7398, 'October–March', 'UNESCO Buddhist complex anchored by Emperor Ashoka’s monumental carved stone dome.', ['unesco', 'buddhist', 'history'], 87, false, 'ASI / MP Tourism'],
  ['Kanha National Park', 'Madhya Pradesh', 'Mandla', 'Kisli', 'Central India', 'wildlife', 'Nature', 22.3345, 80.6115, 'October–June', 'Expansive sal-forest tiger reserve with sweeping meadows and barasingha habitat.', ['wildlife', 'safari', 'forest'], 89, false, 'MP Tourism'],
  ['Bandhavgarh National Park', 'Madhya Pradesh', 'Umaria', 'Tala', 'Central India', 'wildlife', 'Nature', 23.7042, 81.0315, 'October–June', 'Vindhya Hills reserve mixing dense jungle tracks with ancient hilltop fort walls.', ['wildlife', 'safari', 'fort'], 88, false, 'MP Tourism'],
  ['Mahakaleshwar Temple (Ujjain)', 'Madhya Pradesh', 'Ujjain', 'Ujjain', 'Central India', 'temples-spiritual', 'Spiritual', 23.1828, 75.7682, 'October–March', 'Ancient south-facing Jyotirlinga temple along the Shipra River featuring Mahakal Lok corridor.', ['temple', 'jyotirlinga', 'ujjain'], 92, false, 'MP Tourism'],
  ['Orchha Fort Complex', 'Madhya Pradesh', 'Niwari', 'Orchha', 'Central India', 'forts-palaces', 'Heritage', 25.3519, 78.6407, 'October–March', 'River island Bundela palaces, chhatris, and painted ceilings beside the Betwa River.', ['fort', 'palace', 'hidden gem'], 84, true, 'MP Tourism'],
  ['Pachmarhi', 'Madhya Pradesh', 'Narmadapuram', 'Pachmarhi', 'Central India', 'hill-stations', 'Nature', 22.4674, 78.4346, 'October–June', 'Satpura biosphere hill station with sandstone caves, waterfalls, and forest viewpoints.', ['hills', 'waterfall', 'satpura'], 83, false, 'MP Tourism'],
  ['Bhedaghat Marble Rocks', 'Madhya Pradesh', 'Jabalpur', 'Bhedaghat', 'Central India', 'lakes-rivers', 'Nature', 23.1286, 79.8004, 'October–March', 'Towering white marble gorge along the Narmada beside the roaring Dhuandhar Falls.', ['river', 'gorge', 'waterfall'], 85, false, 'MP Tourism'],
  ['Sarafa Bazaar', 'Madhya Pradesh', 'Indore', 'Indore', 'Central India', 'food-streets', 'Leisure', 22.7176, 75.8548, 'Year-round', 'Famous late-evening street food market in Indore offering regional snacks and sweets.', ['food', 'indore', 'night market'], 84, false, 'MP Tourism'],

  // MAHARASHTRA (additional)
  ['Ellora Caves', 'Maharashtra', 'Chhatrapati Sambhajinagar', 'Verul', 'West India', 'historical-monuments', 'Heritage', 20.0268, 75.1779, 'October–March', 'UNESCO monolithic rock-cut temples including the extraordinary Kailasa Temple carved from basalt.', ['unesco', 'caves', 'heritage'], 92, false, 'ASI / Maharashtra Tourism'],
  ['Shirdi Sai Baba Temple', 'Maharashtra', 'Ahilyanagar', 'Shirdi', 'West India', 'temples-spiritual', 'Spiritual', 19.7668, 74.4773, 'Year-round', 'Major pilgrimage sanctuary dedicated to Sai Baba drawing visitors from across India.', ['temple', 'pilgrimage', 'shirdi'], 93, false, 'MTDC'],
  ['Mahabaleshwar', 'Maharashtra', 'Satara', 'Mahabaleshwar', 'West India', 'hill-stations', 'Nature', 17.9237, 73.6586, 'October–June', 'Sahyadri crest hill station famed for strawberry farms, deep valley overlooks, and Venna Lake.', ['hills', 'lake', 'views'], 87, false, 'MTDC'],
  ['Tadoba Andhari Tiger Reserve', 'Maharashtra', 'Chandrapur', 'Chandrapur', 'Central India', 'wildlife', 'Nature', 20.2335, 79.3547, 'November–May', 'Maharashtra’s oldest national park known for teak forests and scenic lake safaris.', ['wildlife', 'safari', 'forest'], 84, false, 'MTDC'],
  ['Alibaug Beach & Kolaba Fort', 'Maharashtra', 'Raigad', 'Alibaug', 'West India', 'beaches-islands', 'Coastal', 18.6414, 72.8722, 'October–March', 'Coastal town south of Mumbai with a tidal sea fort and relaxed Konkan beaches.', ['beach', 'fort', 'konkan'], 81, false, 'MTDC'],
  ['Elephanta Caves', 'Maharashtra', 'Mumbai Suburban', 'Gharapuri Island', 'West India', 'historical-monuments', 'Heritage', 18.9633, 72.9315, 'November–March', 'UNESCO island cave shrines reached by harbour ferry from Mumbai’s Gateway of India.', ['unesco', 'caves', 'island'], 84, false, 'ASI / MTDC'],
  ['Shaniwar Wada', 'Maharashtra', 'Pune', 'Pune', 'West India', 'forts-palaces', 'Heritage', 18.5196, 73.8553, 'October–March', 'Historic 18th-century Peshwa fortification landmark at the centre of Pune.', ['fort', 'pune', 'history'], 82, false, 'MTDC'],
  ['Kaas Plateau', 'Maharashtra', 'Satara', 'Satara', 'West India', 'hidden-gems', 'Nature', 17.7219, 73.8229, 'August–October', 'UNESCO volcanic plateau bursting into seasonal wildflower blooms each post-monsoon.', ['flowers', 'plateau', 'hidden gem'], 80, true, 'MTDC'],
  ['Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', 'Maharashtra', 'Mumbai City', 'Mumbai', 'West India', 'museums', 'Heritage', 18.9269, 72.8326, 'Year-round', 'Indo-Saracenic landmark museum housing Indian sculpture, miniature paintings, and natural history.', ['museum', 'mumbai', 'art'], 83, false, 'MTDC'],
  ['Colaba Causeway', 'Maharashtra', 'Mumbai City', 'Mumbai', 'West India', 'shopping', 'Urban', 18.9206, 72.8313, 'October–March', 'Iconic waterfront shopping strip combining street stalls, boutiques, and historic cafes.', ['shopping', 'mumbai', 'street'], 82, false, 'MTDC'],
  ['Imagicaa Theme Park', 'Maharashtra', 'Raigad', 'Khopoli', 'West India', 'amusement-parks', 'Leisure', 18.7647, 73.2816, 'October–May', 'Large-scale amusement, water, and snow park off the Mumbai–Pune Expressway.', ['theme park', 'family', 'rides'], 80, false, 'Official Park Portal'],

  // MANIPUR
  ['Loktak Lake', 'Manipur', 'Bishnupur', 'Moirang', 'Northeast India', 'lakes-rivers', 'Nature', 24.5594, 93.8142, 'October–March', 'Northeast India’s largest freshwater lake famed for floating phumdi islands and Keibul Lamjao.', ['lake', 'floating islands', 'nature'], 86, false, 'Manipur Tourism'],
  ['Kangla Fort', 'Manipur', 'Imphal West', 'Imphal', 'Northeast India', 'forts-palaces', 'Heritage', 24.8081, 93.9442, 'October–March', 'Historic royal seat of Manipur’s rulers framed by moats, shrines, and archaeological gardens.', ['fort', 'history', 'imphal'], 78, false, 'Manipur Tourism'],
  ['Dzukou Valley (Manipur side)', 'Manipur', 'Senapati', 'Mao', 'Northeast India', 'mountains-valleys', 'Adventure', 25.5567, 94.0725, 'June–September', 'High-altitude rolling valley blanketed in seasonal lilies and bamboo hills.', ['valley', 'trek', 'hidden gem'], 81, true, 'Manipur Tourism'],
  ['Ima Keithel Market', 'Manipur', 'Imphal West', 'Imphal', 'Northeast India', 'shopping', 'Urban', 24.8087, 93.9367, 'Year-round', 'Historic market in Imphal run entirely by women vendors offering handlooms and produce.', ['market', 'culture', 'shopping'], 80, false, 'Manipur Tourism'],

  // MEGHALAYA (additional)
  ['Living Root Bridges (Nongriat)', 'Meghalaya', 'East Khasi Hills', 'Cherrapunji', 'Northeast India', 'hidden-gems', 'Adventure', 25.252, 91.6713, 'October–April', 'Double-decker bioengineered bridges woven from living Ficus roots across rainforest streams.', ['trek', 'hidden gem', 'rainforest'], 90, true, 'Meghalaya Tourism'],
  ['Dawki (Umngot River)', 'Meghalaya', 'West Jaintia Hills', 'Dawki', 'Northeast India', 'lakes-rivers', 'Nature', 25.1846, 92.0211, 'November–March', 'Crystal-clear river gorge offering calm wooden boating along the Jaintia Hills border.', ['river', 'boat', 'nature'], 89, false, 'Meghalaya Tourism'],
  ['Mawlynnong Village', 'Meghalaya', 'East Khasi Hills', 'Mawlynnong', 'Northeast India', 'attractions', 'Nature', 25.2016, 91.9163, 'October–April', 'Hill village celebrated for community cleanliness, bamboo skywalks, and lush gardens.', ['village', 'eco', 'culture'], 83, false, 'Meghalaya Tourism'],
  ['Shillong Peak & Elephant Falls', 'Meghalaya', 'East Khasi Hills', 'Shillong', 'Northeast India', 'waterfalls', 'Nature', 25.5364, 91.8224, 'October–May', 'Three-tiered forested waterfall paired with the highest viewpoint above Shillong plateau.', ['waterfall', 'hills', 'shillong'], 82, false, 'Meghalaya Tourism'],
  ['Laitlum Canyons', 'Meghalaya', 'East Khasi Hills', 'Smit', 'Northeast India', 'mountains-valleys', 'Nature', 25.4488, 91.9082, 'October–April', 'Sweeping misty amphitheatre of steep Khasi Hills gorges and quiet ridge trails.', ['canyon', 'views', 'hidden gem'], 81, true, 'Meghalaya Tourism'],

  // MIZORAM
  ['Reiek Tlang', 'Mizoram', 'Mamit', 'Reiek', 'Northeast India', 'hill-stations', 'Adventure', 23.6949, 92.6079, 'October–March', 'Steep forested peak near Aizawl offering panoramic hill views and a traditional Mizo village.', ['hills', 'trek', 'aizawl'], 78, true, 'Mizoram Tourism'],
  ['Vantawng Falls', 'Mizoram', 'Serchhip', 'Thenzawl', 'Northeast India', 'waterfalls', 'Nature', 23.2558, 92.7528, 'September–February', 'Highest waterfall in Mizoram surrounded by dense bamboo hills in Serchhip district.', ['waterfall', 'bamboo', 'nature'], 79, false, 'Mizoram Tourism'],
  ['Phawngpui Peak (Blue Mountain)', 'Mizoram', 'Lawngtlai', 'Sangau', 'Northeast India', 'mountains-valleys', 'Adventure', 22.6334, 93.0389, 'November–March', 'Mizoram’s highest summit carpeted with rhododendrons and mountain orchids.', ['mountain', 'national park', 'trek'], 75, true, 'Mizoram Tourism'],
  ['Solomon’s Temple (Aizawl)', 'Mizoram', 'Aizawl', 'Aizawl', 'Northeast India', 'temples-spiritual', 'Spiritual', 23.7581, 92.7124, 'October–March', 'Distinctive white marble church landmark sitting on a serene ridge outside central Aizawl.', ['architecture', 'aizawl', 'spiritual'], 74, false, 'Mizoram Tourism'],

  // NAGALAND
  ['Kohima War Cemetery', 'Nagaland', 'Kohima', 'Kohima', 'Northeast India', 'historical-monuments', 'Heritage', 25.667, 94.1031, 'October–March', 'Quiet terraced memorial garden honouring soldiers of the 1944 Battle of Kohima.', ['history', 'memorial', 'kohima'], 82, false, 'Nagaland Tourism'],
  ['Kisama Heritage Village', 'Nagaland', 'Kohima', 'Kisama', 'Northeast India', 'museums', 'Heritage', 25.5882, 94.1155, 'December (Hornbill), Oct–Apr', 'Living cultural amphitheatre hosting the annual Hornbill Festival showcasing Naga traditions.', ['culture', 'festival', 'heritage'], 84, false, 'Nagaland Tourism'],
  ['Dzukou Valley', 'Nagaland', 'Kohima', 'Viswema', 'Northeast India', 'mountains-valleys', 'Adventure', 25.5579, 94.0725, 'June–September', 'Famed trekking valley straddling Nagaland and Manipur with emerald meadows and streams.', ['valley', 'trek', 'nature'], 86, true, 'Nagaland Tourism'],
  ['Khonoma Green Village', 'Nagaland', 'Kohima', 'Khonoma', 'Northeast India', 'hidden-gems', 'Nature', 25.6542, 94.0226, 'October–March', 'Community-conserved Angami village surrounded by alder-forested terraced hillsides.', ['village', 'eco', 'hidden gem'], 79, true, 'Nagaland Tourism'],

  // ODISHA
  ['Konark Sun Temple', 'Odisha', 'Puri', 'Konark', 'East India', 'historical-monuments', 'Heritage', 19.8876, 86.0945, 'October–March', 'UNESCO 13th-century stone temple shaped as Surya’s colossal chariot with carved wheels.', ['unesco', 'temple', 'sculpture'], 93, false, 'ASI / Odisha Tourism'],
  ['Jagannath Temple (Puri)', 'Odisha', 'Puri', 'Puri', 'East India', 'temples-spiritual', 'Spiritual', 19.8049, 85.8179, 'October–March', 'Revered Char Dham coastal shrine famed for its soaring shikhara and annual Rath Yatra.', ['temple', 'char dham', 'puri'], 92, false, 'Odisha Tourism'],
  ['Chilika Lake', 'Odisha', 'Khordha', 'Satapada', 'East India', 'lakes-rivers', 'Nature', 19.6879, 85.446, 'November–February', 'Asia’s largest brackish water lagoon supporting migratory birds and Irrawaddy dolphins.', ['lake', 'birding', 'dolphins'], 87, false, 'Odisha Tourism'],
  ['Simlipal National Park', 'Odisha', 'Mayurbhanj', 'Baripada', 'East India', 'forests-parks', 'Nature', 21.9309, 86.3422, 'November–May', 'UNESCO biosphere reserve combining waterfalls, sal forests, and quiet woodland trails.', ['forest', 'wildlife', 'waterfall'], 79, false, 'Odisha Tourism'],
  ['Lingaraj Temple', 'Odisha', 'Khordha', 'Bhubaneswar', 'East India', 'temples-spiritual', 'Heritage', 20.2383, 85.8339, 'October–March', 'Towering Kalinga-style sandstone temple dominating Bhubaneswar’s historic Old Town.', ['temple', 'kalinga', 'bhubaneswar'], 85, false, 'Odisha Tourism'],
  ['Puri Golden Beach', 'Odisha', 'Puri', 'Puri', 'East India', 'beaches-islands', 'Coastal', 19.7983, 85.8249, 'October–March', 'Wide Bay of Bengal shoreline known for sunrises and traditional sand artistry.', ['beach', 'sunrise', 'puri'], 82, false, 'Odisha Tourism'],

  // PUNJAB
  ['Golden Temple (Harmandir Sahib)', 'Punjab', 'Amritsar', 'Amritsar', 'North India', 'temples-spiritual', 'Spiritual', 31.62, 74.8765, 'October–March', 'Iconic gilded Sikh shrine surrounded by the serene Amrit Sarovar reflection pool.', ['golden temple', 'amritsar', 'spiritual'], 98, false, 'Punjab Tourism'],
  ['Jallianwala Bagh', 'Punjab', 'Amritsar', 'Amritsar', 'North India', 'historical-monuments', 'Heritage', 31.6206, 74.8801, 'October–March', 'Historic walled memorial garden commemorating the 1919 Amritsar tragedy.', ['history', 'memorial', 'amritsar'], 90, false, 'ASI / Punjab Tourism'],
  ['Wagah Border Ceremony', 'Punjab', 'Amritsar', 'Attari', 'North India', 'attractions', 'Heritage', 31.6047, 74.5724, 'October–March', 'Daily evening lowering-of-the-flags ceremonial parade near Amritsar.', ['ceremony', 'amritsar', 'border'], 89, false, 'Punjab Tourism'],
  ['Virasat-e-Khalsa', 'Punjab', 'Rupnagar', 'Anandpur Sahib', 'North India', 'museums', 'Heritage', 31.2356, 76.5061, 'October–March', 'Striking modern museum celebrating five centuries of Sikh history and Punjabi heritage.', ['museum', 'architecture', 'punjab'], 84, false, 'Punjab Tourism'],
  ['Amritsar Heritage Food Street', 'Punjab', 'Amritsar', 'Amritsar', 'North India', 'food-streets', 'Leisure', 31.6215, 74.8753, 'October–March', 'Lively old-city culinary lanes famed for Amritsari kulcha, lassi, and traditional sweets.', ['food', 'amritsar', 'kulcha'], 86, false, 'Punjab Tourism'],

  // RAJASTHAN (additional)
  ['Hawa Mahal', 'Rajasthan', 'Jaipur', 'Jaipur', 'North India', 'forts-palaces', 'Heritage', 26.9239, 75.8267, 'October–March', 'Pink sandstone Palace of Winds pierced by 953 delicately latticed jharokha windows.', ['palace', 'jaipur', 'architecture'], 93, false, 'Rajasthan Tourism'],
  ['Udaipur City Palace & Lake Pichola', 'Rajasthan', 'Udaipur', 'Udaipur', 'North India', 'lakes-rivers', 'Heritage', 24.5764, 73.6835, 'October–March', 'Marble-and-granite royal complex rising dramatically along the tranquil waters of Lake Pichola.', ['lake', 'palace', 'udaipur'], 94, false, 'Rajasthan Tourism'],
  ['Mehrangarh Fort', 'Rajasthan', 'Jodhpur', 'Jodhpur', 'North India', 'forts-palaces', 'Heritage', 26.2981, 73.0185, 'October–March', 'Towering sandstone citadel soaring above Jodhpur’s cobalt-blue old quarter.', ['fort', 'jodhpur', 'museum'], 92, false, 'Rajasthan Tourism'],
  ['Jaisalmer Fort & Sam Dunes', 'Rajasthan', 'Jaisalmer', 'Jaisalmer', 'North India', 'forts-palaces', 'Heritage', 26.9124, 70.9126, 'October–February', 'Living golden sandstone desert fort paired with sweeping Thar Desert dune vistas.', ['unesco', 'desert', 'fort'], 91, false, 'Rajasthan Tourism'],
  ['Ranthambore National Park', 'Rajasthan', 'Sawai Madhopur', 'Sawai Madhopur', 'North India', 'wildlife', 'Nature', 26.0173, 76.5026, 'October–May', 'Former royal hunting reserve combining scenic lakes, fort ruins, and tiger safaris.', ['wildlife', 'safari', 'fort'], 89, false, 'Rajasthan Tourism'],
  ['Pushkar Brahma Temple & Lake', 'Rajasthan', 'Ajmer', 'Pushkar', 'North India', 'temples-spiritual', 'Spiritual', 26.4899, 74.5511, 'October–March', 'Sacred desert town ringed by bathing ghats and one of India’s rare Brahma temples.', ['temple', 'lake', 'pushkar'], 84, false, 'Rajasthan Tourism'],
  ['Mount Abu (Dilwara Temples)', 'Rajasthan', 'Sirohi', 'Mount Abu', 'North India', 'hill-stations', 'Heritage', 24.5926, 72.7156, 'October–March', 'Aravalli hill station famed for intricately carved white marble Jain temples and Nakki Lake.', ['hills', 'marble', 'temple'], 85, false, 'Rajasthan Tourism'],
  ['Johari Bazaar', 'Rajasthan', 'Jaipur', 'Jaipur', 'North India', 'shopping', 'Urban', 26.9196, 75.8266, 'October–March', 'Historic Jaipur market known for Kundan jewellery, gemstones, and bandhani textiles.', ['shopping', 'jaipur', 'bazaar'], 83, false, 'Rajasthan Tourism'],
  ['Bundi Stepwells & Taragarh Fort', 'Rajasthan', 'Bundi', 'Bundi', 'North India', 'hidden-gems', 'Heritage', 25.4426, 75.6373, 'October–March', 'Atmospheric Hadoti town filled with ornate stepwells and painted palace chambers.', ['stepwell', 'hidden gem', 'fort'], 80, true, 'Rajasthan Tourism'],

  // SIKKIM
  ['Tsomgo Lake', 'Sikkim', 'Gangtok', 'Gangtok', 'Northeast India', 'lakes-rivers', 'Nature', 27.3742, 88.7634, 'March–May, Oct–Dec', 'Glacial high-altitude alpine lake east of Gangtok ringed by steep snow-dusted peaks.', ['lake', 'mountains', 'sikkim'], 89, false, 'Sikkim Tourism'],
  ['Nathula Pass', 'Sikkim', 'Gangtok', 'Nathula', 'Northeast India', 'mountains-valleys', 'Adventure', 27.3866, 88.8309, 'May–October', 'Historic high mountain pass along the Indo-Tibetan Silk Route requiring advance permits.', ['pass', 'snow', 'permit'], 88, false, 'Sikkim Tourism'],
  ['Rumtek Monastery', 'Sikkim', 'Gangtok', 'Rumtek', 'Northeast India', 'temples-spiritual', 'Spiritual', 27.2886, 88.5618, 'March–May, Oct–Dec', 'Grand Tibetan Buddhist monastery housing murals, shrines, and panoramic valley decks.', ['monastery', 'buddhist', 'sikkim'], 85, false, 'Sikkim Tourism'],
  ['Yumthang Valley', 'Sikkim', 'Mangan', 'Lachung', 'Northeast India', 'mountains-valleys', 'Nature', 27.8268, 88.6958, 'March–May', 'High-elevation Valley of Flowers carpeted in rhododendrons beside the Teesta headwaters.', ['valley', 'flowers', 'north sikkim'], 87, false, 'Sikkim Tourism'],
  ['Pelling (Kanchenjunga Views)', 'Sikkim', 'Gyalshing', 'Pelling', 'Northeast India', 'hill-stations', 'Nature', 27.3198, 88.2401, 'October–May', 'West Sikkim ridge town known for sunrise views of Kanchenjunga and skywalk bridges.', ['mountains', 'views', 'hills'], 86, false, 'Sikkim Tourism'],

  // TAMIL NADU (additional)
  ['Brihadeeswarar Temple (Thanjavur)', 'Tamil Nadu', 'Thanjavur', 'Thanjavur', 'South India', 'temples-spiritual', 'Heritage', 10.7828, 79.1318, 'October–March', 'UNESCO 11th-century Chola granite marvel crowned by a monolithic capstone vimana.', ['unesco', 'chola', 'temple'], 93, false, 'ASI / Tamil Nadu Tourism'],
  ['Kodaikanal Lake & Coaker’s Walk', 'Tamil Nadu', 'Dindigul', 'Kodaikanal', 'South India', 'hill-stations', 'Nature', 10.2381, 77.4892, 'October–May', 'Star-shaped lake and misty Palani Hills viewpoints ringed by eucalyptus woods.', ['hills', 'lake', 'nature'], 89, false, 'Tamil Nadu Tourism'],
  ['Rameswaram (Ramanathaswamy)', 'Tamil Nadu', 'Ramanathapuram', 'Rameswaram', 'South India', 'temples-spiritual', 'Coastal', 9.2881, 79.3174, 'October–April', 'Sacred island pilgrimage temple famous for its sculpted, endlessly receding pillared corridors.', ['temple', 'island', 'char dham'], 91, false, 'Tamil Nadu Tourism'],
  ['Pondicherry-border Pichavaram', 'Tamil Nadu', 'Cuddalore', 'Chidambaram', 'South India', 'forests-parks', 'Nature', 11.4316, 79.7764, 'November–February', 'Labyrinthine coastal mangrove forest explored via quiet wooden rowboats.', ['mangroves', 'boat', 'hidden gem'], 81, true, 'Tamil Nadu Tourism'],
  ['Chettinad (Karaikudi)', 'Tamil Nadu', 'Sivaganga', 'Karaikudi', 'South India', 'hidden-gems', 'Heritage', 10.0731, 78.7805, 'October–March', 'Heritage towns showcasing palatial courtyard mansions, Athangudi tiles, and famed cuisine.', ['mansions', 'food', 'hidden gem'], 80, true, 'Tamil Nadu Tourism'],
  ['Mudumalai National Park', 'Tamil Nadu', 'Nilgiris', 'Masinagudi', 'South India', 'wildlife', 'Nature', 11.5924, 76.5553, 'October–May', 'Lush Nilgiri forest sanctuary bridging Bandipur and Wayanad wildlife corridors.', ['wildlife', 'safari', 'forest'], 82, false, 'Tamil Nadu Tourism'],
  ['Yercaud', 'Tamil Nadu', 'Salem', 'Yercaud', 'South India', 'hill-stations', 'Nature', 11.7753, 78.2093, 'October–June', 'Relaxed Shevaroy Hills coffee retreat with Emerald Lake and scenic hairpin bends.', ['hills', 'lake', 'weekend'], 78, false, 'Tamil Nadu Tourism'],
  ['Dhanushkodi Ghost Town', 'Tamil Nadu', 'Ramanathapuram', 'Dhanushkodi', 'South India', 'beaches-islands', 'Coastal', 9.174, 79.4176, 'October–March', 'Dramatic sand-spit peninsula meeting both the Bay of Bengal and Indian Ocean.', ['beach', 'ruins', 'hidden gem'], 84, true, 'Tamil Nadu Tourism'],
  ['T. Nagar Shopping District', 'Tamil Nadu', 'Chennai', 'Chennai', 'South India', 'shopping', 'Urban', 13.0418, 80.2341, 'November–February', 'Vibrant Chennai retail quarter renowned for Kanchipuram silk sarees and gold jewellery.', ['shopping', 'silk', 'chennai'], 81, false, 'Tamil Nadu Tourism'],

  // TRIPURA
  ['Ujjayanta Palace', 'Tripura', 'West Tripura', 'Agartala', 'Northeast India', 'forts-palaces', 'Heritage', 23.8371, 91.2827, 'October–March', 'Graceful white neoclassical royal palace set among reflecting pools housing Tripura State Museum.', ['palace', 'museum', 'agartala'], 81, false, 'Tripura Tourism'],
  ['Neermahal Palace', 'Tripura', 'Sepahijala', 'Melaghar', 'Northeast India', 'lakes-rivers', 'Heritage', 23.4956, 91.3204, 'October–March', 'Picturesque red-and-white water palace standing in the middle of Rudrasagar Lake.', ['water palace', 'lake', 'hidden gem'], 82, true, 'Tripura Tourism'],
  ['Unakoti Rock Carvings', 'Tripura', 'Unakoti', 'Kailashahar', 'Northeast India', 'hidden-gems', 'Heritage', 24.3168, 92.0672, 'October–March', 'Forest hillside studded with colossal ancient bas-relief rock sculptures and waterfalls.', ['sculpture', 'forest', 'hidden gem'], 80, true, 'ASI / Tripura Tourism'],
  ['Tripura Sundari Temple', 'Tripura', 'Gomati', 'Udaipur', 'Northeast India', 'temples-spiritual', 'Spiritual', 23.5169, 91.4988, 'October–March', 'Historic brick-and-plaster Shakti Peetha reflected in the serene Kalyan Sagar lake.', ['temple', 'spiritual', 'lake'], 78, false, 'Tripura Tourism'],

  // UTTAR PRADESH (additional)
  ['Fatehpur Sikri', 'Uttar Pradesh', 'Agra', 'Fatehpur Sikri', 'North India', 'historical-monuments', 'Heritage', 27.0945, 77.6679, 'October–March', 'UNESCO red sandstone imperial capital featuring Buland Darwaza and carved royal pavilions.', ['unesco', 'mughal', 'agra'], 88, false, 'ASI / UP Tourism'],
  ['Ayodhya Ram Mandir', 'Uttar Pradesh', 'Ayodhya', 'Ayodhya', 'North India', 'temples-spiritual', 'Spiritual', 26.7956, 82.1944, 'October–March', 'Major Nagara-style sandstone temple complex along the Sarayu River.', ['temple', 'ayodhya', 'pilgrimage'], 95, false, 'UP Tourism'],
  ['Agra Fort', 'Uttar Pradesh', 'Agra', 'Agra', 'North India', 'forts-palaces', 'Heritage', 27.1795, 78.0211, 'October–March', 'UNESCO red sandstone Mughal fortress overlooking the Yamuna River near the Taj Mahal.', ['unesco', 'fort', 'agra'], 91, false, 'ASI / UP Tourism'],
  ['Sarnath', 'Uttar Pradesh', 'Varanasi', 'Sarnath', 'North India', 'historical-monuments', 'Spiritual', 25.3814, 83.0228, 'October–March', 'Sacred Buddhist site where Buddha delivered his first sermon, anchored by Dhamek Stupa.', ['buddhist', 'stupa', 'varanasi'], 85, false, 'ASI / UP Tourism'],
  ['Bara Imambara', 'Uttar Pradesh', 'Lucknow', 'Lucknow', 'North India', 'historical-monuments', 'Heritage', 26.8691, 80.9126, 'October–March', '18th-century Awadhi monument celebrated for its columnless vaulted hall and Bhool Bhulaiya maze.', ['awadhi', 'lucknow', 'architecture'], 86, false, 'UP Tourism'],
  ['Dudhwa National Park', 'Uttar Pradesh', 'Lakhimpur Kheri', 'Palia', 'North India', 'wildlife', 'Nature', 28.4931, 80.6542, 'November–May', 'Terai grassland and sal forest reserve on the Indo-Nepal border.', ['wildlife', 'forest', 'terai'], 77, true, 'UP Tourism'],
  ['Chowk Food Lane (Lucknow)', 'Uttar Pradesh', 'Lucknow', 'Lucknow', 'North India', 'food-streets', 'Leisure', 26.8673, 80.9039, 'October–March', 'Historic culinary quarter famed for traditional Awadhi kebabs, kulfi, and makkhan malai.', ['food', 'lucknow', 'awadhi'], 84, false, 'UP Tourism'],
  ['Sangam (Prayagraj)', 'Uttar Pradesh', 'Prayagraj', 'Prayagraj', 'North India', 'lakes-rivers', 'Spiritual', 25.4307, 81.8842, 'October–March', 'Sacred confluence of the Ganga, Yamuna, and mythical Saraswati rivers.', ['river', 'spiritual', 'prayagraj'], 89, false, 'UP Tourism'],

  // UTTARAKHAND
  ['Rishikesh (Laxman Jhula)', 'Uttarakhand', 'Tehri Garhwal', 'Rishikesh', 'North India', 'adventure', 'Spiritual', 30.1264, 78.3292, 'September–April', 'Himalayan foothills river town blending yoga retreats, evening Ganga aarti, and rafting.', ['yoga', 'river', 'rafting'], 94, false, 'Uttarakhand Tourism'],
  ['Nainital & Naini Lake', 'Uttarakhand', 'Nainital', 'Nainital', 'North India', 'hill-stations', 'Nature', 29.3919, 79.4542, 'March–June, Oct–Nov', 'Pear-shaped mountain lake ringed by Kumaon ridges, ropeway viewpoints, and heritage promenades.', ['lake', 'hills', 'kumaon'], 90, false, 'Uttarakhand Tourism'],
  ['Jim Corbett National Park', 'Uttarakhand', 'Nainital', 'Ramnagar', 'North India', 'wildlife', 'Nature', 29.53, 78.7747, 'November–June', 'India’s oldest national park spanning Himalayan foothills, riverbeds, and dense sal forests.', ['safari', 'wildlife', 'tiger'], 91, false, 'Uttarakhand Tourism'],
  ['Kedarnath Temple', 'Uttarakhand', 'Rudraprayag', 'Kedarnath', 'North India', 'temples-spiritual', 'Spiritual', 30.7352, 79.0669, 'May–June, Sep–Oct', 'High-altitude stone Jyotirlinga temple framed by snow-crowned Garhwal Himalayan peaks.', ['temple', 'char dham', 'himalayas'], 95, false, 'Uttarakhand Tourism'],
  ['Valley of Flowers', 'Uttarakhand', 'Chamoli', 'Ghangaria', 'North India', 'mountains-valleys', 'Nature', 30.728, 79.6053, 'July–September', 'UNESCO alpine meadow bursting with rare Himalayan wildflowers during the summer monsoon.', ['unesco', 'valley', 'trek'], 90, false, 'Uttarakhand Tourism'],
  ['Mussoorie (Kempty Falls)', 'Uttarakhand', 'Dehradun', 'Mussoorie', 'North India', 'hill-stations', 'Leisure', 30.4598, 78.0644, 'March–June, Oct–Dec', 'Popular Garhwal hill ridge overlooking the Doon Valley with scenic waterfalls and walks.', ['hills', 'views', 'family'], 87, false, 'Uttarakhand Tourism'],
  ['Auli Ski Slopes', 'Uttarakhand', 'Chamoli', 'Auli', 'North India', 'adventure', 'Adventure', 30.5293, 79.5666, 'December–March, May–Oct', 'High-altitude oak-fringed bugyal offering winter skiing and Nanda Devi panorama views.', ['ski', 'mountains', 'cable car'], 84, false, 'Uttarakhand Tourism'],
  ['Chopta & Tungnath', 'Uttarakhand', 'Rudraprayag', 'Chopta', 'North India', 'hidden-gems', 'Adventure', 30.4796, 79.217, 'April–November', 'Quiet alpine meadow serving as the trailhead to the lofty Tungnath Shiva shrine.', ['trek', 'hidden gem', 'meadow'], 83, true, 'Uttarakhand Tourism'],

  // WEST BENGAL
  ['Darjeeling (Tiger Hill)', 'West Bengal', 'Darjeeling', 'Darjeeling', 'East India', 'hill-stations', 'Nature', 27.041, 88.2663, 'October–May', 'Historic tea-garden hill station famed for its Himalayan toy train and Kanchenjunga sunrises.', ['tea', 'hills', 'unesco'], 93, false, 'West Bengal Tourism'],
  ['Sundarbans National Park', 'West Bengal', 'South 24 Parganas', 'Canning', 'East India', 'forests-parks', 'Nature', 21.9497, 89.1833, 'October–March', 'UNESCO tidal mangrove delta criss-crossed by estuaries supporting rich estuarine wildlife.', ['unesco', 'mangroves', 'safari'], 89, false, 'West Bengal Tourism'],
  ['Victoria Memorial', 'West Bengal', 'Kolkata', 'Kolkata', 'East India', 'museums', 'Heritage', 22.5448, 88.3426, 'October–March', 'Grand white Makrana marble museum and landscaped gardens at the heart of Kolkata.', ['museum', 'kolkata', 'marble'], 91, false, 'West Bengal Tourism'],
  ['Howrah Bridge', 'West Bengal', 'Kolkata', 'Kolkata', 'East India', 'attractions', 'Urban', 22.5851, 88.3468, 'October–March', 'Iconic steel cantilever bridge spanning the Hooghly River linking Kolkata and Howrah.', ['landmark', 'kolkata', 'river'], 88, false, 'West Bengal Tourism'],
  ['Kalimpong', 'West Bengal', 'Kalimpong', 'Kalimpong', 'East India', 'hill-stations', 'Nature', 27.0594, 88.4695, 'October–May', 'Relaxed Eastern Himalayan ridge known for orchid nurseries, monasteries, and Teesta views.', ['hills', 'monastery', 'hidden gem'], 79, true, 'West Bengal Tourism'],
  ['Park Street Food Strip', 'West Bengal', 'Kolkata', 'Kolkata', 'East India', 'food-streets', 'Leisure', 22.5535, 88.3526, 'October–March', 'Celebrated dining boulevard uniting heritage bakeries, cafes, and Kolkata culinary classics.', ['food', 'kolkata', 'cafes'], 83, false, 'West Bengal Tourism'],
  ['Santiniketan', 'West Bengal', 'Birbhum', 'Bolpur', 'East India', 'historical-monuments', 'Heritage', 23.6789, 87.6852, 'October–February', 'UNESCO cultural landscape founded by Rabindranath Tagore uniting art, crafts, and open-air learning.', ['unesco', 'art', 'culture'], 82, false, 'West Bengal Tourism'],

  // === ALL 8 UNION TERRITORIES ===
  // 1. ANDAMAN AND NICOBAR ISLANDS
  ['Radhanagar Beach (Havelock)', 'Andaman and Nicobar Islands', 'South Andaman', 'Swaraj Dweep', 'South India', 'beaches-islands', 'Coastal', 11.9845, 92.9508, 'November–April', 'Powdery white-sand Andaman bay backed by lush coastal rainforest and clear turquoise water.', ['island', 'beach', 'sunset'], 93, false, 'Andaman Tourism'],
  ['Cellular Jail National Memorial', 'Andaman and Nicobar Islands', 'South Andaman', 'Sri Vijaya Puram', 'South India', 'historical-monuments', 'Heritage', 11.6736, 92.7478, 'October–May', 'Historic colonial-era radial prison preserved as a national freedom struggle memorial.', ['history', 'museum', 'island'], 87, false, 'Andaman Tourism'],
  ['Elephant Beach Coral Reefs', 'Andaman and Nicobar Islands', 'South Andaman', 'Swaraj Dweep', 'South India', 'adventure', 'Coastal', 12.0119, 92.9447, 'November–April', 'Clear shallow island reef popular for guided snorkelling and sea-walk excursions.', ['snorkelling', 'coral', 'island'], 84, false, 'Andaman Tourism'],
  ['Neil Island (Natural Bridge)', 'Andaman and Nicobar Islands', 'South Andaman', 'Shaheed Dweep', 'South India', 'hidden-gems', 'Coastal', 11.8323, 93.0402, 'November–April', 'Quiet coral island featuring a sculpted tidal rock arch and calm cycling lanes.', ['island', 'hidden gem', 'coast'], 81, true, 'Andaman Tourism'],

  // 2. CHANDIGARH
  ['Rock Garden of Chandigarh', 'Chandigarh', 'Chandigarh', 'Chandigarh', 'North India', 'museums', 'Urban', 30.7525, 76.8101, 'October–March', 'Inventive open-air sculpture park crafted from recycled ceramics, glass, and stone.', ['art', 'garden', 'chandigarh'], 88, false, 'Chandigarh Tourism'],
  ['Sukhna Lake', 'Chandigarh', 'Chandigarh', 'Chandigarh', 'North India', 'lakes-rivers', 'Leisure', 30.7421, 76.8188, 'October–March', 'Foothill reservoir lined with walking promenades, rowing docks, and sunrise views.', ['lake', 'walking', 'chandigarh'], 86, false, 'Chandigarh Tourism'],
  ['Capitol Complex', 'Chandigarh', 'Chandigarh', 'Chandigarh', 'North India', 'historical-monuments', 'Heritage', 30.7592, 76.8056, 'October–March', 'UNESCO modernist architectural ensemble designed by Le Corbusier framed by the Open Hand.', ['unesco', 'architecture', 'modernism'], 82, false, 'Chandigarh Tourism'],
  ['Sector 17 Plaza', 'Chandigarh', 'Chandigarh', 'Chandigarh', 'North India', 'shopping', 'Urban', 30.7405, 76.7821, 'October–March', 'Pedestrian city-centre square offering flagship shops, cafes, and evening fountains.', ['shopping', 'urban', 'chandigarh'], 79, false, 'Chandigarh Tourism'],

  // 3. DADRA AND NAGAR HAVELI AND DAMAN AND DIU
  ['Diu Fort', 'Dadra and Nagar Haveli and Daman and Diu', 'Diu', 'Diu', 'West India', 'forts-palaces', 'Coastal', 20.7141, 70.9964, 'October–March', 'Expansive 16th-century sea fortress lined with cannons overlooking the Arabian Sea.', ['fort', 'sea', 'diu'], 83, false, 'Daman & Diu Tourism'],
  ['Nagoa Beach', 'Dadra and Nagar Haveli and Daman and Diu', 'Diu', 'Nagoa', 'West India', 'beaches-islands', 'Coastal', 20.7037, 70.9225, 'October–March', 'Horseshoe palm-lined beach bordered by Hoka trees offering calm shallow swimming.', ['beach', 'palm', 'diu'], 81, false, 'Daman & Diu Tourism'],
  ['Moti Daman Fort (St. Jerome)', 'Dadra and Nagar Haveli and Daman and Diu', 'Daman', 'Daman', 'West India', 'historical-monuments', 'Coastal', 20.4091, 72.8339, 'October–March', 'Bastioned coastal enclave preserving churches, lighthouse walks, and sea breezes.', ['fort', 'heritage', 'daman'], 77, false, 'Daman & Diu Tourism'],
  ['Dudhni Lake (Silvassa)', 'Dadra and Nagar Haveli and Daman and Diu', 'Dadra and Nagar Haveli', 'Silvassa', 'West India', 'lakes-rivers', 'Nature', 20.1743, 73.1128, 'October–March', 'Scenic forested reservoir tucked near the Sahyadri foothills ideal for calm boating.', ['lake', 'forest', 'hidden gem'], 74, true, 'DNH Tourism'],

  // 4. DELHI
  ['Red Fort (Lal Qila)', 'Delhi', 'Central Delhi', 'New Delhi', 'North India', 'forts-palaces', 'Heritage', 28.6562, 77.241, 'October–March', 'UNESCO monumental red sandstone citadel housing royal pavilions and museums.', ['unesco', 'fort', 'delhi'], 94, false, 'ASI / Delhi Tourism'],
  ['Qutub Minar', 'Delhi', 'South Delhi', 'New Delhi', 'North India', 'historical-monuments', 'Heritage', 28.5245, 77.1855, 'October–March', 'UNESCO towering fluted sandstone minaret surrounded by early Indo-Islamic arches.', ['unesco', 'monument', 'delhi'], 93, false, 'ASI / Delhi Tourism'],
  ['India Gate & Kartavya Path', 'Delhi', 'New Delhi', 'New Delhi', 'North India', 'attractions', 'Urban', 28.6129, 77.2295, 'October–March', 'Iconic ceremonial war memorial avenue lined with illuminated lawns and reflection pools.', ['landmark', 'delhi', 'evening'], 94, false, 'Delhi Tourism'],
  ['Humayun’s Tomb', 'Delhi', 'South East Delhi', 'New Delhi', 'North India', 'historical-monuments', 'Heritage', 28.5933, 77.2507, 'October–March', 'UNESCO garden tomb showcasing refined red sandstone and white marble symmetry.', ['unesco', 'mughal', 'garden'], 90, false, 'ASI / Delhi Tourism'],
  ['Lotus Temple', 'Delhi', 'South Delhi', 'New Delhi', 'North India', 'temples-spiritual', 'Spiritual', 28.5535, 77.2588, 'October–March', 'Striking marble Bahá’í House of Worship sculpted as 27 serene blooming petals.', ['architecture', 'marble', 'delhi'], 91, false, 'Delhi Tourism'],
  ['Akshardham Temple', 'Delhi', 'East Delhi', 'New Delhi', 'North India', 'temples-spiritual', 'Spiritual', 28.6127, 77.2773, 'October–March', 'Intricately carved sandstone cultural complex celebrating Indian heritage and architecture.', ['temple', 'culture', 'delhi'], 91, false, 'Official Complex Portal'],
  ['Chandni Chowk Food & Bazaar', 'Delhi', 'Central Delhi', 'Old Delhi', 'North India', 'food-streets', 'Urban', 28.6506, 77.2303, 'October–March', 'Historic Old Delhi market network famed for street food, spices, and wedding textiles.', ['food', 'shopping', 'delhi'], 89, false, 'Delhi Tourism'],
  ['National Museum New Delhi', 'Delhi', 'New Delhi', 'New Delhi', 'North India', 'museums', 'Heritage', 28.6118, 77.2195, 'Year-round', 'Flagship archive showcasing Harappan relics, Buddhist sculptures, and Chola bronzes.', ['museum', 'history', 'delhi'], 85, false, 'Delhi Tourism'],

  // 5. JAMMU AND KASHMIR
  ['Dal Lake (Srinagar)', 'Jammu and Kashmir', 'Srinagar', 'Srinagar', 'North India', 'lakes-rivers', 'Nature', 34.1119, 74.8685, 'April–October', 'Alpine valley lake renowned for carved cedar houseboats, floating gardens, and shikara rides.', ['lake', 'houseboat', 'kashmir'], 96, false, 'J&K Tourism'],
  ['Gulmarg Gondola & Meadows', 'Jammu and Kashmir', 'Baramulla', 'Gulmarg', 'North India', 'mountains-valleys', 'Adventure', 34.0484, 74.3805, 'Year-round (Snow: Dec–Mar)', 'High-altitude meadow bowl offering sweeping Himalayan skiing and cable car rides.', ['snow', 'ski', 'mountains'], 93, false, 'J&K Tourism'],
  ['Pahalgam (Betaab Valley)', 'Jammu and Kashmir', 'Anantnag', 'Pahalgam', 'North India', 'mountains-valleys', 'Nature', 34.0161, 75.315, 'April–October', 'Glacial river valley framed by towering pine slopes along the Lidder River.', ['valley', 'river', 'kashmir'], 91, false, 'J&K Tourism'],
  ['Vaishno Devi Shrine', 'Jammu and Kashmir', 'Reasi', 'Katra', 'North India', 'temples-spiritual', 'Spiritual', 33.0308, 74.949, 'March–October', 'Revered Trikuta Mountain cave pilgrimage reached along a scenic hilltop trail.', ['temple', 'pilgrimage', 'mountains'], 94, false, 'Shrine Board / J&K Tourism'],
  ['Gurez Valley', 'Jammu and Kashmir', 'Bandipora', 'Dawar', 'North India', 'hidden-gems', 'Nature', 34.6331, 74.8355, 'June–September', 'Secluded Himalayan valley framed by Habba Khatoon peak and the Kishanganga River.', ['valley', 'hidden gem', 'kashmir'], 82, true, 'J&K Tourism'],

  // 6. LADAKH
  ['Pangong Tso Lake', 'Ladakh', 'Leh', 'Spangmik', 'North India', 'lakes-rivers', 'Nature', 33.7595, 78.6674, 'May–September', 'Color-shifting high-altitude saltwater lake stretching across stark trans-Himalayan ridges.', ['lake', 'ladakh', 'road trip'], 96, false, 'Ladakh Tourism'],
  ['Nubra Valley (Hunder Dunes)', 'Ladakh', 'Leh', 'Hunder', 'North India', 'mountains-valleys', 'Adventure', 34.5811, 77.4959, 'May–September', 'Cold high-altitude river valley blending silver sand dunes, orchards, and Diskit Monastery.', ['valley', 'dunes', 'ladakh'], 93, false, 'Ladakh Tourism'],
  ['Leh Palace & Shanti Stupa', 'Ladakh', 'Leh', 'Leh', 'North India', 'forts-palaces', 'Heritage', 34.1662, 77.5861, 'May–September', 'Nine-storey mud-brick royal palace paired with a hilltop white peace stupa over Leh.', ['palace', 'stupa', 'ladakh'], 90, false, 'Ladakh Tourism'],
  ['Tso Moriri Lake', 'Ladakh', 'Leh', 'Korzok', 'North India', 'hidden-gems', 'Nature', 32.9126, 78.3186, 'May–September', 'Quiet high-altitude Changthang wetland lake frequented by migratory Himalayan birds.', ['lake', 'hidden gem', 'ladakh'], 85, true, 'Ladakh Tourism'],
  ['Thiksey Monastery', 'Ladakh', 'Leh', 'Thiksey', 'North India', 'temples-spiritual', 'Spiritual', 34.0561, 77.6669, 'May–September', 'Tiered whitewashed monastery complex rising up an Indus Valley rocky crag.', ['monastery', 'buddhist', 'ladakh'], 88, false, 'Ladakh Tourism'],

  // 7. LAKSHADWEEP
  ['Agatti Island Lagoon', 'Lakshadweep', 'Lakshadweep', 'Agatti', 'South India', 'beaches-islands', 'Coastal', 10.8532, 72.1943, 'October–May', 'Slender coral island rimmed by luminous turquoise lagoons and white sandbars (permit required).', ['island', 'lagoon', 'permit'], 88, false, 'Lakshadweep Tourism'],
  ['Bangaram Atoll', 'Lakshadweep', 'Lakshadweep', 'Bangaram', 'South India', 'beaches-islands', 'Coastal', 10.9389, 72.2882, 'October–May', 'Tranquil coral atoll known for crystal-clear snorkelling reefs and quiet horizons.', ['atoll', 'coral', 'hidden gem'], 85, true, 'Lakshadweep Tourism'],
  ['Minicoy Island Lighthouse', 'Lakshadweep', 'Lakshadweep', 'Minicoy', 'South India', 'hidden-gems', 'Coastal', 8.2738, 73.0496, 'October–May', 'Southernmost coral atoll featuring a historic lighthouse and distinct Maldivian-influenced culture.', ['island', 'lighthouse', 'hidden gem'], 80, true, 'Lakshadweep Tourism'],

  // 8. PUDUCHERRY
  ['Promenade Beach (Rock Beach)', 'Puducherry', 'Puducherry', 'Puducherry', 'South India', 'beaches-islands', 'Coastal', 11.9338, 79.8358, 'October–March', 'Car-free seaside boulevard framed by colonial heritage landmarks and Bay of Bengal waves.', ['beach', 'promenade', 'heritage'], 87, false, 'Puducherry Tourism'],
  ['Auroville Matrimandir Viewpoint', 'Puducherry', 'Viluppuram', 'Auroville', 'South India', 'attractions', 'Spiritual', 12.007, 79.8106, 'October–March', 'Peaceful international township centered around the gilded geodesic Matrimandir dome.', ['spiritual', 'architecture', 'eco'], 88, false, 'Auroville / Puducherry Tourism'],
  ['French Quarter (White Town)', 'Puducherry', 'Puducherry', 'Puducherry', 'South India', 'historical-monuments', 'Heritage', 11.9316, 79.8342, 'October–March', 'Bougainvillea-draped streets featuring mustard-yellow villas, bakeries, and quiet courtyards.', ['heritage', 'cafes', 'architecture'], 89, false, 'Puducherry Tourism'],
  ['Paradise Beach (Chunnambar)', 'Puducherry', 'Puducherry', 'Chunnambar', 'South India', 'beaches-islands', 'Coastal', 11.8842, 79.8186, 'October–March', 'Quiet sandbar stretch reached by a scenic backwater ferry south of central Puducherry.', ['beach', 'boat', 'coastal'], 83, false, 'Puducherry Tourism'],

  // EXTRA POPULAR / HIDDEN GEM DESTINATIONS TO EXCEED 215+ TOTAL
  ['Araku Coffee Museum', 'Andhra Pradesh', 'Alluri Sitharama Raju', 'Araku', 'South India', 'museums', 'Leisure', 18.3273, 82.8775, 'October–March', 'Interactive hillside exhibit celebrating Eastern Ghats tribal coffee cultivation.', ['coffee', 'museum', 'araku'], 74, false, 'AP Tourism'],
  ['Coringa Wildlife Sanctuary', 'Andhra Pradesh', 'Kakinada', 'Kakinada', 'South India', 'wildlife', 'Nature', 16.8299, 82.2485, 'November–February', 'Quiet coastal mangrove boardwalk sanctuary rich in kingfishers and estuarine flora.', ['mangroves', 'birding', 'hidden gem'], 75, true, 'AP Tourism'],
  ['Maredumilli Forests', 'Andhra Pradesh', 'Alluri Sitharama Raju', 'Maredumilli', 'South India', 'forests-parks', 'Nature', 17.6001, 81.7166, 'October–February', 'Dense Eastern Ghats bamboo woodland featuring Jalatharangini falls and eco-stays.', ['forest', 'waterfall', 'hidden gem'], 76, true, 'AP Tourism'],
  ['Kawal Tiger Reserve', 'Telangana', 'Mancherial', 'Jannaram', 'South India', 'wildlife', 'Nature', 19.1243, 79.0044, 'November–May', 'Protected teak and dry deciduous forest corridor in northern Telangana.', ['forest', 'wildlife', 'safari'], 73, true, 'Telangana Tourism'],
  ['Bogatha Waterfall', 'Telangana', 'Mulugu', 'Wazeedu', 'South India', 'waterfalls', 'Nature', 18.3389, 80.5067, 'July–November', 'Wide scenic forest cascade in Mulugu district surrounded by rocky hills and greenery.', ['waterfall', 'monsoon', 'hidden gem'], 77, true, 'Telangana Tourism'],
  ['Bhongir Fort', 'Telangana', 'Yadadri Bhuvanagiri', 'Bhongir', 'South India', 'forts-palaces', 'Adventure', 17.5082, 78.8878, 'October–March', 'Egg-shaped monolithic granite hill fort accessible by a steep stone climb near Hyderabad.', ['fort', 'trek', 'monolith'], 78, true, 'Telangana Tourism'],
  ['Madikeri Raja’s Seat', 'Karnataka', 'Kodagu', 'Madikeri', 'South India', 'attractions', 'Nature', 12.4151, 75.7367, 'October–March', 'Hilltop pavilion overlooking Coorg’s rolling green valleys and evening mist.', ['views', 'coorg', 'sunset'], 79, false, 'Karnataka Tourism'],
  ['Shravanabelagola', 'Karnataka', 'Hassan', 'Shravanabelagola', 'South India', 'temples-spiritual', 'Heritage', 12.8573, 76.4879, 'October–March', 'Ancient Jain pilgrimage site featuring the towering monolithic statue of Gommateshwara.', ['jain', 'monolith', 'heritage'], 83, false, 'ASI / Karnataka Tourism'],
  ['Belur & Halebidu Temples', 'Karnataka', 'Hassan', 'Belur', 'South India', 'historical-monuments', 'Heritage', 13.165, 75.8655, 'October–March', 'UNESCO Hoysala soapstone temple ensembles famous for extraordinary microscopic carvings.', ['unesco', 'hoysala', 'sculpture'], 86, false, 'ASI / Karnataka Tourism'],
  ['Kudremukh National Park', 'Karnataka', 'Chikkamagaluru', 'Kudremukh', 'South India', 'mountains-valleys', 'Adventure', 13.2185, 75.2528, 'October–February', 'Shola grasslands and rolling horse-face peak inside the Western Ghats biosphere.', ['trek', 'mountains', 'forest'], 82, true, 'Karnataka Tourism'],
  ['Aihole Heritage Village', 'Karnataka', 'Bagalkot', 'Aihole', 'South India', 'hidden-gems', 'Heritage', 16.0185, 75.882, 'October–March', 'Quiet cradle of Indian stone temple architecture holding over a hundred Chalukya shrines.', ['temples', 'hidden gem', 'history'], 77, true, 'ASI'],
  ['Kumarakom Bird Sanctuary', 'Kerala', 'Kottayam', 'Kumarakom', 'South India', 'wildlife', 'Nature', 9.6267, 76.4285, 'November–February', 'Vembanad Lake wetland sanctuary sheltering migratory waterfowl along tranquil trails.', ['birding', 'backwaters', 'nature'], 81, false, 'Kerala Tourism'],
  ['Silent Valley National Park', 'Kerala', 'Palakkad', 'Mukkali', 'South India', 'forests-parks', 'Nature', 11.0977, 76.4292, 'December–April', 'Pristine tropical evergreen rainforest tucked deep in the Nilgiri Hills.', ['rainforest', 'nature', 'hidden gem'], 79, true, 'Kerala Tourism'],
  ['Poovar Island Backwaters', 'Kerala', 'Thiruvananthapuram', 'Poovar', 'South India', 'lakes-rivers', 'Coastal', 8.3168, 77.0785, 'October–March', 'Estuary where calm mangrove backwaters meet golden sandbars and the Arabian Sea.', ['backwaters', 'beach', 'boat'], 80, false, 'Kerala Tourism'],
  ['Jatayu Earth’s Center', 'Kerala', 'Kollam', 'Chadayamangalam', 'South India', 'attractions', 'Adventure', 8.8664, 76.8671, 'October–March', 'Hilltop sculpture park reached by cable car overlooking southern Kerala’s rocky ridges.', ['sculpture', 'cable car', 'views'], 81, false, 'Kerala Tourism'],
  ['Coonoor (Sim’s Park)', 'Tamil Nadu', 'Nilgiris', 'Coonoor', 'South India', 'hill-stations', 'Nature', 11.353, 76.7959, 'October–May', 'Quieter Nilgiri tea town beside Ooty with botanical terraces and Dolphin’s Nose views.', ['tea', 'hills', 'nilgiris'], 80, false, 'Tamil Nadu Tourism'],
  ['Hogenakkal Falls', 'Tamil Nadu', 'Dharmapuri', 'Hogenakkal', 'South India', 'waterfalls', 'Nature', 12.1182, 77.777, 'July–January', 'Multi-channel Kaveri River gorge waterfalls navigated in traditional circular coracles.', ['waterfall', 'coracle', 'river'], 82, false, 'Tamil Nadu Tourism'],
  ['Kumbakonam Temple Town', 'Tamil Nadu', 'Thanjavur', 'Kumbakonam', 'South India', 'temples-spiritual', 'Heritage', 10.9602, 79.3845, 'October–March', 'Historic Kaveri delta town dotted with Chola shrines, silk looms, and brassware workshops.', ['temples', 'chola', 'heritage'], 80, false, 'Tamil Nadu Tourism'],
  ['Velankanni Basilica', 'Tamil Nadu', 'Nagapattinam', 'Velankanni', 'South India', 'temples-spiritual', 'Coastal', 10.6808, 79.8453, 'October–March', 'Iconic coastal white Gothic church visited by pilgrims along the Coromandel shore.', ['church', 'coast', 'spiritual'], 83, false, 'Tamil Nadu Tourism'],
  ['Panchgani Table Land', 'Maharashtra', 'Satara', 'Panchgani', 'West India', 'hill-stations', 'Nature', 17.9249, 73.8007, 'September–May', 'Volcanic flat-top plateau offering wide Sahyadri valley views near Mahabaleshwar.', ['plateau', 'hills', 'views'], 79, false, 'MTDC'],
  ['Matheran', 'Maharashtra', 'Raigad', 'Matheran', 'West India', 'hill-stations', 'Nature', 18.9866, 73.2679, 'October–May', 'Vehicle-free Western Ghats hill station lined with red-earth forest paths and cliff viewpoints.', ['eco', 'hills', 'toy train'], 84, false, 'MTDC'],
  ['Ganpatipule Beach', 'Maharashtra', 'Ratnagiri', 'Ganpatipule', 'West India', 'beaches-islands', 'Coastal', 17.1449, 73.2666, 'October–March', 'Clean Konkan beach town combining gentle surf with a revered seaside Ganesha shrine.', ['beach', 'temple', 'konkan'], 80, false, 'MTDC'],
  ['Bhandardara Lake', 'Maharashtra', 'Ahilyanagar', 'Bhandardara', 'West India', 'lakes-rivers', 'Nature', 19.5553, 73.7604, 'June–February', 'Quiet Sahyadri reservoir near Mount Kalsubai framed by monsoon cascades and fireflies.', ['lake', 'hills', 'hidden gem'], 79, true, 'MTDC'],
  ['Champaner-Pavagadh', 'Gujarat', 'Panchmahal', 'Halol', 'West India', 'historical-monuments', 'Heritage', 22.4859, 73.533, 'October–March', 'UNESCO archaeological park uniting hill-fort ruins, mosques, and stepped water tanks.', ['unesco', 'fort', 'heritage'], 78, true, 'ASI / Gujarat Tourism'],
  ['Modhera Sun Temple', 'Gujarat', 'Mehsana', 'Modhera', 'West India', 'temples-spiritual', 'Heritage', 23.5835, 72.133, 'October–March', 'Solanki-era sandstone temple framed by the geometric stepped Suryakund water tank.', ['temple', 'stepwell', 'architecture'], 82, true, 'ASI / Gujarat Tourism'],
  ['Saputara Hill Station', 'Gujarat', 'Dang', 'Saputara', 'West India', 'hill-stations', 'Nature', 20.5798, 73.7495, 'August–March', 'Verdant Sahyadri plateau offering serene lakeside walks, ropeways, and tribal art.', ['hills', 'lake', 'nature'], 76, false, 'Gujarat Tourism'],
  ['Chittorgarh Fort', 'Rajasthan', 'Chittorgarh', 'Chittorgarh', 'North India', 'forts-palaces', 'Heritage', 24.8879, 74.6451, 'October–March', 'UNESCO sprawling hilltop citadel filled with victory towers, palaces, and reservoirs.', ['unesco', 'fort', 'history'], 87, false, 'ASI / Rajasthan Tourism'],
  ['Kumbhalgarh Fort', 'Rajasthan', 'Rajsamand', 'Kumbhalgarh', 'North India', 'forts-palaces', 'Heritage', 25.1476, 73.5872, 'October–March', 'Mewar mountain fortress circled by a towering 36 km perimeter stone wall.', ['unesco', 'fort', 'aravalli'], 86, false, 'ASI / Rajasthan Tourism'],
  ['Mandawa Havelis', 'Rajasthan', 'Jhunjhunu', 'Mandawa', 'North India', 'hidden-gems', 'Heritage', 28.052, 75.1466, 'October–March', 'Shekhawati heritage town renowned for open-air frescoed merchant mansions.', ['havelis', 'art', 'hidden gem'], 77, true, 'Rajasthan Tourism'],
  ['Spiti Dhankar Monastery', 'Himachal Pradesh', 'Lahaul and Spiti', 'Dhankar', 'North India', 'hidden-gems', 'Spiritual', 32.0897, 78.2121, 'June–September', 'Dramatic cliffside gompa poised above the confluence of the Spiti and Pin rivers.', ['monastery', 'spiti', 'hidden gem'], 81, true, 'Himachal Tourism'],
  ['Bir Billing', 'Himachal Pradesh', 'Kangra', 'Bir', 'North India', 'adventure', 'Adventure', 32.0434, 76.7235, 'March–June, Oct–Nov', 'Mountain paragliding capital combining Himalayan thermals with peaceful Tibetan monasteries.', ['paragliding', 'adventure', 'hills'], 86, false, 'Himachal Tourism'],
  ['Dalhousie', 'Himachal Pradesh', 'Chamba', 'Dalhousie', 'North India', 'hill-stations', 'Leisure', 32.5387, 75.971, 'March–June, Oct–Nov', 'Pine-shaded five-hill retreat blending colonial architecture with Dainkund ridge walks.', ['hills', 'pine', 'nature'], 82, false, 'Himachal Tourism'],
  ['Bhimtal Lake', 'Uttarakhand', 'Nainital', 'Bhimtal', 'North India', 'lakes-rivers', 'Nature', 29.3446, 79.5637, 'March–June, Oct–Nov', 'Calm Kumaon hill lake featuring an island aquarium and quieter wooded shores.', ['lake', 'hills', 'kumaon'], 79, false, 'Uttarakhand Tourism'],
  ['Haridwar (Har Ki Pauri)', 'Uttarakhand', 'Haridwar', 'Haridwar', 'North India', 'temples-spiritual', 'Spiritual', 29.9567, 78.171, 'October–March', 'Ancient Ganga gateway city famed for evening riverfront aarti and pilgrimage ghats.', ['temple', 'river', 'spiritual'], 91, false, 'Uttarakhand Tourism'],
  ['Lansdowne', 'Uttarakhand', 'Pauri Garhwal', 'Lansdowne', 'North India', 'hidden-gems', 'Nature', 29.8377, 78.6871, 'March–June, Oct–Nov', 'Quiet pine-covered Garhwal hill station ideal for slow walks and mountain views.', ['hills', 'quiet', 'hidden gem'], 77, true, 'Uttarakhand Tourism'],
  ['Sanchi to Bhimbetka Caves', 'Madhya Pradesh', 'Raisen', 'Bhimbetka', 'Central India', 'historical-monuments', 'Heritage', 22.9395, 77.6124, 'October–March', 'UNESCO prehistoric rock shelters preserving Paleolithic and Mesolithic cave paintings.', ['unesco', 'caves', 'history'], 83, true, 'ASI / MP Tourism'],
  ['Maheshwar Ghats', 'Madhya Pradesh', 'Khargone', 'Maheshwar', 'Central India', 'lakes-rivers', 'Heritage', 22.1774, 75.5882, 'October–March', 'Serene Narmada riverfront fort, stone steps, and renowned handloom weaving lanes.', ['river', 'handloom', 'fort'], 81, true, 'MP Tourism'],
  ['Daringbadi', 'Odisha', 'Kandhamal', 'Daringbadi', 'East India', 'hill-stations', 'Nature', 19.9089, 84.1322, 'October–March', 'Cool pine-and-coffee hill retreat in Odisha’s Eastern Ghats dotted with quiet valleys.', ['hills', 'coffee', 'hidden gem'], 76, true, 'Odisha Tourism'],
  ['Bhitarkanika National Park', 'Odisha', 'Kendrapara', 'Rajnagar', 'East India', 'wildlife', 'Nature', 20.718, 86.8669, 'November–February', 'Mangrove estuarine reserve renowned for river safaris and nesting migratory birds.', ['mangroves', 'wildlife', 'boat'], 78, true, 'Odisha Tourism'],
  ['Raghurajpur Heritage Village', 'Odisha', 'Puri', 'Raghurajpur', 'East India', 'shopping', 'Heritage', 19.8825, 85.8295, 'October–March', 'Artisan village famed for Pattachitra scroll painting, palm-leaf engravings, and folk crafts.', ['art', 'crafts', 'culture'], 77, true, 'Odisha Tourism'],
  ['Sonmarg Glacier Valley', 'Jammu and Kashmir', 'Ganderbal', 'Sonmarg', 'North India', 'mountains-valleys', 'Nature', 34.3033, 75.2911, 'May–October', 'Alpine meadow valley framed by glacial streams and snow-capped ridges.', ['valley', 'glacier', 'kashmir'], 88, false, 'J&K Tourism'],
  ['Nubra Turtuk Village', 'Ladakh', 'Leh', 'Turtuk', 'North India', 'hidden-gems', 'Heritage', 34.8473, 76.8286, 'May–September', 'Scenic Balti orchard village set deep in the Shyok River canyon near the Karakoram range.', ['village', 'apricot', 'hidden gem'], 82, true, 'Ladakh Tourism'],
  ['Hemis Monastery', 'Ladakh', 'Leh', 'Hemis', 'North India', 'temples-spiritual', 'Spiritual', 33.9136, 77.7042, 'May–September', 'Wealthy mountain monastery nestled in a dramatic gorge celebrated for its summer mask festival.', ['monastery', 'festival', 'ladakh'], 85, false, 'Ladakh Tourism'],
  ['Haflong Lake & Hills', 'Assam', 'Dima Hasao', 'Haflong', 'Northeast India', 'hill-stations', 'Nature', 25.1645, 93.0185, 'October–March', 'Assam’s only hill station set amid emerald ridges, bamboo groves, and Haflong Lake.', ['hills', 'lake', 'hidden gem'], 74, true, 'Assam Tourism'],
  ['Pobitora Wildlife Sanctuary', 'Assam', 'Morigaon', 'Mayong', 'Northeast India', 'wildlife', 'Nature', 26.2389, 92.054, 'November–April', 'Compact grassland sanctuary near Guwahati known for high densities of one-horned rhinos.', ['wildlife', 'safari', 'assam'], 79, false, 'Assam Tourism'],
  ['Tadoba Kolsa Range', 'Maharashtra', 'Chandrapur', 'Kolsa', 'Central India', 'forests-parks', 'Nature', 20.1753, 79.4422, 'November–May', 'Quiet southern forest zone of the Tadoba reserve ideal for birding and dry woodland drives.', ['forest', 'wildlife', 'quiet'], 72, true, 'MTDC'],
  ['Amritsar Gobindgarh Fort', 'Punjab', 'Amritsar', 'Amritsar', 'North India', 'forts-palaces', 'Heritage', 31.6248, 74.8599, 'October–March', 'Restored 19th-century mud-and-brick fort showcasing Punjabi folk arts and museums.', ['fort', 'museum', 'amritsar'], 78, false, 'Punjab Tourism'],
  ['Gwalior Fort', 'Madhya Pradesh', 'Gwalior', 'Gwalior', 'Central India', 'forts-palaces', 'Heritage', 26.2299, 78.1695, 'October–March', 'Imposing hilltop sandstone fortress famed for blue-tiled Man Singh Palace and rock-cut shrines.', ['fort', 'palace', 'history'], 85, false, 'MP Tourism'],
  ['Bhimashankar Temple', 'Maharashtra', 'Pune', 'Khed', 'West India', 'temples-spiritual', 'Nature', 19.072, 73.5356, 'October–March', 'Jyotirlinga shrine nestled deep inside the Sahyadri hills wildlife sanctuary.', ['temple', 'forest', 'trek'], 83, false, 'MTDC'],
  ['Nandi Hills', 'Karnataka', 'Chikkaballapur', 'Nandi', 'South India', 'hill-stations', 'Nature', 13.3702, 77.6835, 'September–February', 'Ancient hilltop fortress famous for sea-of-clouds sunrises north of Bengaluru.', ['sunrise', 'hills', 'weekend'], 85, false, 'Karnataka Tourism'],
  ['Kanyakumari Vivekananda Rock', 'Tamil Nadu', 'Kanniyakumari', 'Kanyakumari', 'South India', 'attractions', 'Spiritual', 8.078, 77.5554, 'October–March', 'Iconic coastal islet monument reached by ferry where three seas converge.', ['monument', 'island', 'coast'], 88, false, 'Tamil Nadu Tourism'],
  ['Ramoji Studio Gardens', 'Telangana', 'Ranga Reddy', 'Abdullapurmet', 'South India', 'amusement-parks', 'Leisure', 17.2558, 78.6819, 'October–March', 'Expansive studio experience combining film sets, live shows, and family attractions.', ['family', 'film', 'hyderabad'], 83, false, 'Telangana Tourism'],
  ['Nicobar Ross Island (Netaji)', 'Andaman and Nicobar Islands', 'South Andaman', 'Sri Vijaya Puram', 'South India', 'historical-monuments', 'Coastal', 11.6766, 92.7623, 'October–May', 'Short ferry ride from Port Blair leading to banyan-entwined heritage ruins and sea views.', ['island', 'ruins', 'history'], 80, false, 'Andaman Tourism'],
  ['Bastar Dholkal Ganesh', 'Chhattisgarh', 'Dantewada', 'Bailadila', 'Central India', 'adventure', 'Spiritual', 18.7024, 81.2797, 'October–March', 'Forested ridge trek rising to a thousand-year-old monolithic stone shrine in Bailadila.', ['trek', 'hidden gem', 'heritage'], 75, true, 'Chhattisgarh Tourism'],
  ['Arunachal Itanagar Gompa', 'Arunachal Pradesh', 'Papum Pare', 'Itanagar', 'Northeast India', 'temples-spiritual', 'Spiritual', 27.0872, 93.6053, 'October–April', 'Yellow-roofed Tibetan Buddhist shrine commanding views over Itanagar valley.', ['monastery', 'itanagar', 'hills'], 73, false, 'Arunachal Tourism'],
  ['Dzuleke Eco Village', 'Nagaland', 'Kohima', 'Dzuleke', 'Northeast India', 'hidden-gems', 'Nature', 25.6197, 93.9615, 'October–March', 'Tiny misty river valley village embraced by forested ridges west of Kohima.', ['village', 'hidden gem', 'nature'], 74, true, 'Nagaland Tourism'],
  ['Tam Dil Lake', 'Mizoram', 'Saitual', 'Saitual', 'Northeast India', 'lakes-rivers', 'Nature', 23.7385, 92.9522, 'October–March', 'Tranquil forested lake eastward from Aizawl suited to peaceful picnics and boating.', ['lake', 'hills', 'nature'], 73, true, 'Mizoram Tourism'],
  ['Dampa Tiger Reserve', 'Mizoram', 'Mamit', 'West Phaileng', 'Northeast India', 'wildlife', 'Nature', 23.5999, 92.3924, 'November–March', 'Largest wildlife reserve in Mizoram carpeted with rolling tropical hills and streams.', ['wildlife', 'forest', 'mizoram'], 71, true, 'Mizoram Tourism'],
  ['Jampui Hills', 'Tripura', 'North Tripura', 'Vanghmun', 'Northeast India', 'hill-stations', 'Nature', 24.0067, 92.2832, 'October–March', 'Tripura’s scenic hill ridge celebrated for orange orchards and misty sunrise overlooks.', ['hills', 'views', 'hidden gem'], 76, true, 'Tripura Tourism'],
  ['Bhubaneswar Nandankanan Zoo', 'Odisha', 'Khordha', 'Bhubaneswar', 'East India', 'wildlife', 'Nature', 20.3958, 85.8258, 'October–March', 'Expansive botanical and zoological park woven around Kanjia Lake and woodland trails.', ['wildlife', 'family', 'lake'], 81, false, 'Odisha Tourism'],
  ['Kushinagar Parinirvana Stupa', 'Uttar Pradesh', 'Kushinagar', 'Kushinagar', 'North India', 'temples-spiritual', 'Spiritual', 26.7399, 83.8891, 'October–March', 'Serene Buddhist pilgrimage town marking the Mahaparinirvana site of Gautama Buddha.', ['buddhist', 'pilgrimage', 'stupa'], 82, false, 'UP Tourism'],
  ['Bithoor Ganga Ghats', 'Uttar Pradesh', 'Kanpur Nagar', 'Bithoor', 'North India', 'lakes-rivers', 'Spiritual', 26.6126, 80.2719, 'October–March', 'Historic riverside heritage town lined with quiet temples and stone bathing steps.', ['river', 'heritage', 'spiritual'], 73, true, 'UP Tourism'],
  ['Kapurthala Jagatjit Palace', 'Punjab', 'Kapurthala', 'Kapurthala', 'North India', 'forts-palaces', 'Heritage', 31.379, 75.38, 'October–March', 'Grand Indo-French inspired palace architecture anchored inside Kapurthala town.', ['palace', 'architecture', 'hidden gem'], 75, true, 'Punjab Tourism'],
  ['Tilyar Lake', 'Haryana', 'Rohtak', 'Rohtak', 'North India', 'lakes-rivers', 'Leisure', 28.8828, 76.647, 'October–March', 'Landscaped lakeside retreat and park along the Delhi–Rohtak highway.', ['lake', 'family', 'weekend'], 71, false, 'Haryana Tourism'],
  ['Gaya Vishnupad Temple', 'Bihar', 'Gaya', 'Gaya', 'East India', 'temples-spiritual', 'Spiritual', 24.7779, 85.0085, 'October–March', 'Revered 18th-century basalt stone temple overlooking the sacred Falgu River ghats.', ['temple', 'gaya', 'pilgrimage'], 83, false, 'Bihar Tourism'],
  ['Valmiki Tiger Reserve', 'Bihar', 'West Champaran', 'Valmiki Nagar', 'East India', 'forests-parks', 'Nature', 27.4368, 83.9134, 'November–April', 'Himalayan-foothill forest sanctuary along the Gandak River in northern Bihar.', ['forest', 'wildlife', 'bihar'], 75, true, 'Bihar Tourism'],
  ['Jamshedpur Jubilee Park', 'Jharkhand', 'East Singhbhum', 'Jamshedpur', 'East India', 'attractions', 'Leisure', 22.8118, 86.1859, 'October–March', 'Expansive botanical gardens, fountains, and lakefront pathways in the heart of Jamshedpur.', ['park', 'family', 'lake'], 76, false, 'Jharkhand Tourism'],
  ['Parasnath Hills (Shikharji)', 'Jharkhand', 'Giridih', 'Madhuban', 'East India', 'temples-spiritual', 'Spiritual', 23.9634, 86.1296, 'October–March', 'Jharkhand’s highest forested hill peak revered as a major Jain pilgrimage circuit.', ['temple', 'jain', 'trek'], 82, false, 'Jharkhand Tourism'],
  ['Udaipur Sajjangarh Monsoon Palace', 'Rajasthan', 'Udaipur', 'Udaipur', 'North India', 'forts-palaces', 'Heritage', 24.5936, 73.639, 'October–March', 'White hilltop royal pavilion surveying Udaipur’s lakes and Aravalli ridges at sunset.', ['palace', 'sunset', 'udaipur'], 84, false, 'Rajasthan Tourism'],
  ['Sawai Madhopur Shilpgram', 'Rajasthan', 'Sawai Madhopur', 'Sawai Madhopur', 'North India', 'shopping', 'Heritage', 26.0115, 76.382, 'October–March', 'Crafts centre highlighting traditional Rajasthani textiles, pottery, and rural artistry.', ['crafts', 'shopping', 'culture'], 73, true, 'Rajasthan Tourism'],
  ['Ravangla Buddha Park', 'Sikkim', 'Namchi', 'Ravangla', 'Northeast India', 'temples-spiritual', 'Spiritual', 27.3069, 88.3639, 'October–May', 'Serene terraced mountainside park crowned by a soaring seated Buddha statue.', ['buddha', 'mountains', 'sikkim'], 84, false, 'Sikkim Tourism'],
  ['Bishnupur Terracotta Temples', 'West Bengal', 'Bankura', 'Bishnupur', 'East India', 'hidden-gems', 'Heritage', 23.068, 87.3198, 'October–March', 'Malla-dynasty brick temples celebrated for intricate terracotta storytelling panels.', ['terracotta', 'temples', 'hidden gem'], 79, true, 'West Bengal Tourism'],
  ['Mandarmani Beach', 'West Bengal', 'Purba Medinipur', 'Mandarmani', 'East India', 'beaches-islands', 'Coastal', 21.6626, 87.7024, 'October–March', 'Long quiet Bay of Bengal shoreline south of Kolkata known for calm sunrise walks.', ['beach', 'coast', 'weekend'], 76, false, 'West Bengal Tourism'],
  ['Hauz Khas Village & Fort', 'Delhi', 'South Delhi', 'New Delhi', 'North India', 'attractions', 'Urban', 28.5535, 77.1945, 'October–March', 'Lakeside medieval reservoir complex paired with art galleries, boutiques, and dining.', ['fort', 'lake', 'cafes'], 85, false, 'Delhi Tourism'],
  ['Sarojini Nagar Market', 'Delhi', 'New Delhi', 'New Delhi', 'North India', 'shopping', 'Urban', 28.5744, 77.1994, 'October–March', 'Bustling South Delhi shopping hub famous for apparel bargains and lively lanes.', ['shopping', 'delhi', 'urban'], 82, false, 'Delhi Tourism'],
  ['Puducherry Botanical Garden', 'Puducherry', 'Puducherry', 'Puducherry', 'South India', 'attractions', 'Nature', 11.9301, 79.8226, 'October–March', 'Shaded 19th-century tree sanctuary offering calm walking loops near the old railway station.', ['garden', 'nature', 'family'], 73, false, 'Puducherry Tourism'],
  ['EsselWorld Bird Park / Marine Drive', 'Maharashtra', 'Mumbai City', 'Mumbai', 'West India', 'attractions', 'Coastal', 18.9438, 72.8235, 'October–March', 'Sweeping curved seafront promenade glowing along Back Bay from Nariman Point to Chowpatty.', ['coast', 'mumbai', 'sunset'], 90, false, 'MTDC'],
  ['Chowpatty Food Beach', 'Maharashtra', 'Mumbai City', 'Mumbai', 'West India', 'food-streets', 'Coastal', 18.9548, 72.8114, 'October–March', 'Classic Arabian Sea shoreline known for Mumbai chaat, bhel puri, and evening crowds.', ['food', 'mumbai', 'beach'], 84, false, 'MTDC'],
  ['Puri Raghurajpur Crafts Lane', 'Odisha', 'Puri', 'Konark', 'East India', 'food-streets', 'Leisure', 19.8056, 85.8258, 'October–March', 'Coastal sweet shops and traditional Odia temple-town culinary stalls along Grand Road.', ['food', 'puri', 'sweets'], 74, false, 'Odisha Tourism'],
  ['Diu Naida Caves', 'Dadra and Nagar Haveli and Daman and Diu', 'Diu', 'Diu', 'West India', 'hidden-gems', 'Nature', 20.7148, 70.9794, 'October–March', 'Atmospheric labyrinth of sunlit yellow-sandstone caverns carved beneath Diu’s plateau.', ['caves', 'hidden gem', 'photography'], 79, true, 'Daman & Diu Tourism'],
  ['Kalpeni Island', 'Lakshadweep', 'Lakshadweep', 'Kalpeni', 'South India', 'beaches-islands', 'Coastal', 10.0725, 73.6439, 'October–May', 'Scenic coral island cluster sharing a calm crystal lagoon ideal for kayaking and reef views.', ['island', 'kayaking', 'lagoon'], 78, true, 'Lakshadweep Tourism'],
  ['Zanskar Valley', 'Ladakh', 'Kargil', 'Padum', 'North India', 'adventure', 'Adventure', 33.4658, 76.8851, 'June–September', 'Remote trans-Himalayan canyon dotted with cliff monasteries and turquoise river gorges.', ['trek', 'mountains', 'hidden gem'], 84, true, 'Ladakh Tourism'],
  ['Dachigam National Park', 'Jammu and Kashmir', 'Srinagar', 'Srinagar', 'North India', 'wildlife', 'Nature', 34.1426, 75.0434, 'April–October', 'Alpine valley forest reserve just east of Srinagar preserving habitats for the Kashmir stag.', ['wildlife', 'mountains', 'forest'], 78, true, 'J&K Tourism'],
  ['Dras War Memorial', 'Ladakh', 'Kargil', 'Dras', 'North India', 'historical-monuments', 'Heritage', 34.4328, 75.7695, 'May–October', 'Solemn sandstone memorial along the Srinagar–Leh highway honouring the 1999 Kargil bravehearts.', ['history', 'memorial', 'ladakh'], 87, false, 'Ladakh Tourism'],
  ['Aizawl Bara Bazaar', 'Mizoram', 'Aizawl', 'Aizawl', 'Northeast India', 'shopping', 'Urban', 23.7294, 92.7176, 'October–March', 'Hillside main market offering traditional Mizo puan weaves, bamboo crafts, and local produce.', ['shopping', 'culture', 'aizawl'], 74, false, 'Mizoram Tourism'],
  ['Nongkhnum River Island', 'Meghalaya', 'West Khasi Hills', 'Nongstoin', 'Northeast India', 'hidden-gems', 'Nature', 25.4981, 91.2134, 'October–April', 'Vast serene river island bordered by sandy river beaches, meadows, and roaring waterfalls.', ['island', 'hidden gem', 'meghalaya'], 76, true, 'Meghalaya Tourism'],
  ['Sualkuchi Silk Village', 'Assam', 'Kamrup', 'Sualkuchi', 'Northeast India', 'shopping', 'Heritage', 26.1695, 91.5646, 'October–March', 'Historic Brahmaputra handloom village famed for golden Muga and white Pat silk weaving.', ['silk', 'shopping', 'heritage'], 78, true, 'Assam Tourism'],
  ['Kutch Mandvi Beach & Palace', 'Gujarat', 'Kutch', 'Mandvi', 'West India', 'beaches-islands', 'Coastal', 22.8318, 69.3497, 'October–March', 'Coastal Kutch heritage town uniting Vijay Vilas Palace, shipyards, and sunset sands.', ['beach', 'palace', 'kutch'], 80, false, 'Gujarat Tourism'],
  ['Dharamshala Cricket Stadium', 'Himachal Pradesh', 'Kangra', 'Dharamshala', 'North India', 'attractions', 'Leisure', 32.1976, 76.3259, 'March–June, Sep–Nov', 'High-altitude stadium framed dramatically by the snow-covered Dhauladhar mountain wall.', ['stadium', 'views', 'mountains'], 84, false, 'Himachal Tourism'],
  ['Chandigarh Rose Garden', 'Chandigarh', 'Chandigarh', 'Chandigarh', 'North India', 'attractions', 'Nature', 30.7469, 76.7819, 'February–March', 'Zakir Hussain botanical rose park spanning landscaped lawns and floral walking paths.', ['garden', 'flowers', 'chandigarh'], 78, false, 'Chandigarh Tourism'],
];

export const EXPANDED_INDIA_DESTINATIONS: Destination[] = INDIA_EXPANSION_TUPLES.map(buildEntry);
