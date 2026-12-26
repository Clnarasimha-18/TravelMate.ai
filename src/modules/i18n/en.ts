export interface TranslationDictionary {
  // Navigation & shell
  home: string;
  dashboard: string;
  discover: string;
  explore: string;
  map: string;
  plan: string;
  aiPlanner: string;
  journeyPlanner: string;
  admin: string;
  planJourney: string;
  signInWithGoogle: string;
  signingIn: string;
  signOut: string;
  appearance: string;
  light: string;
  dark: string;
  system: string;
  language: string;
  searchLanguages: string;
  indianLanguages: string;
  internationalLanguages: string;
  aiFallbackHint: string;
  noLanguagesMatch: string;
  back: string;
  backTo: string;
  collapseSidebar: string;
  expandSidebar: string;

  // Home page
  heroTitle: string;
  heroSubtitle: string;
  heroSearchPlaceholder: string;
  heroExploreBtn: string;
  destinationsIndexed: string;
  statesCovered: string;
  planMultiStop: string;
  viewAllCategories: string;
  exploreByRegionTitle: string;
  exploreByRegionDesc: string;
  exploreRegion: string;
  placeSingular: string;
  placePlural: string;
  featuredTitle: string;
  featuredDesc: string;
  browseAllPlaces: string;
  hdShowcaseTitle: string;
  hdShowcaseDesc: string;
  browseFullGallery: string;
  viewFullHd: string;
  openDestinationGuide: string;
  trendingTitle: string;
  trendingDesc: string;
  seeAllTrending: string;
  hiddenGemsTitle: string;
  hiddenGemsDesc: string;
  allHiddenGems: string;
  collectionsTitle: string;
  collectionsDesc: string;
  browseCollection: string;
  routeBannerTitle: string;
  routeBannerDesc: string;
  openAiBuilder: string;

  // Categories (short labels)
  catTemples: string;
  catBeaches: string;
  catMonuments: string;
  catForts: string;
  catWaterfalls: string;
  catHillStations: string;
  catValleys: string;
  catForests: string;
  catLakes: string;
  catHiddenGems: string;

  // Regions
  regSouthIndia: string;
  regWestIndia: string;
  regNorthIndia: string;
  regNortheastIndia: string;

  // Footer
  footerTagline: string;
  footerExplore: string;
  footerPlatform: string;
  footerAllDestinations: string;
  footerPlanJourney: string;
  footerMapExplorer: string;
  footerHiddenGems: string;
  footerAiPlanner: string;
  footerMyJourneys: string;
  footerAdmin: string;
  footerDisclaimer: string;
  footerStorage: string;

  // Explore & AI Planner headers
  explorePageTitle: string;
  suggestPlace: string;
  plannerPageTitle: string;
  plannerPageSubtitle: string;
  tabItineraryBuilder: string;
  tabAiAssistant: string;
  assistantTitle: string;
  assistantSubtitle: string;
  assistantGreeting: string;
  assistantPlaceholder: string;
  send: string;
  clearChat: string;
  copy: string;
  copied: string;
  exploreLinksLabel: string;
  draftingAdvice: string;
  aiDisclaimer: string;
}

export type TranslationKey = keyof TranslationDictionary;

export const EN_TRANSLATIONS: TranslationDictionary = {
  home: 'Home',
  dashboard: 'Dashboard',
  discover: 'Discover',
  explore: 'Explore',
  map: 'Map',
  plan: 'Plan',
  aiPlanner: 'AI Planner',
  journeyPlanner: 'Journey Planner',
  admin: 'Admin',
  planJourney: 'Plan Journey',
  signInWithGoogle: 'Sign in with Google',
  signingIn: 'Signing in…',
  signOut: 'Sign out',
  appearance: 'Appearance',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  language: 'Language',
  searchLanguages: 'Search 45 languages…',
  indianLanguages: 'Indian Languages',
  internationalLanguages: 'International Languages',
  aiFallbackHint: 'Full-site translation · AI replies in selected language',
  noLanguagesMatch: 'No matching language found.',
  back: 'Back',
  backTo: 'Back to {label}',
  collapseSidebar: 'Collapse sidebar',
  expandSidebar: 'Expand sidebar',

  heroTitle: 'Discover India in HD. Plan your multi-stop journey.',
  heroSubtitle:
    'Browse curated destinations across all 28 states and 8 Union Territories in high-definition photography, and map realistic road, rail, or bike itineraries with AI assistance.',
  heroSearchPlaceholder: 'Search Tirumala, Taj Mahal, Hampi, Goa, Leh, Tawang...',
  heroExploreBtn: 'Explore Destinations',
  destinationsIndexed: '{count} destinations indexed',
  statesCovered: '{count} states & UTs covered',
  planMultiStop: 'Plan a Multi-Stop Journey',
  viewAllCategories: 'View all categories',
  exploreByRegionTitle: 'Explore India by region',
  exploreByRegionDesc:
    'All 28 states and 8 Union Territories organised into clean regional hubs ready to grow worldwide.',
  exploreRegion: 'Explore region',
  placeSingular: 'place',
  placePlural: 'places',
  featuredTitle: 'Featured destinations',
  featuredDesc:
    'Editorially highlighted monuments, hill retreats, sacred complexes, and coastlines captured in high-definition photography.',
  browseAllPlaces: 'Browse all {count} places',
  hdShowcaseTitle: 'Explore India in high definition',
  hdShowcaseDesc:
    'Preview iconic Indian landmarks in crisp full-resolution photography. Select a destination below or click the image to view fullscreen.',
  browseFullGallery: 'Browse full HD gallery',
  viewFullHd: 'View Full HD',
  openDestinationGuide: 'Open destination guide',
  trendingTitle: 'Trending now',
  trendingDesc: 'Popular destinations travellers are bookmarking for upcoming seasonal trips.',
  seeAllTrending: 'See all trending',
  hiddenGemsTitle: 'Hidden gems',
  hiddenGemsDesc:
    'Lesser-known limestone caverns, canyon citadels, UNESCO stone shrines, and cloud-forest waterfalls.',
  allHiddenGems: 'All hidden gems',
  collectionsTitle: 'Popular travel collections',
  collectionsDesc:
    'Themed multi-destination circuits ready to open in the Journey Planner or save to your dashboard.',
  browseCollection: 'Browse collection',
  routeBannerTitle: 'Plan multi-destination routes with live Google Maps & AI',
  routeBannerDesc:
    'Pick a starting city, final destination, and intermediate stops — like Hyderabad → Kurnool → Gandikota → Ahobilam → Tirupati. Compare travel modes, discover nearby places along your corridor, and export a PDF itinerary.',
  openAiBuilder: 'Open AI Itinerary Builder',

  catTemples: 'Temples',
  catBeaches: 'Beaches',
  catMonuments: 'Monuments',
  catForts: 'Forts',
  catWaterfalls: 'Waterfalls',
  catHillStations: 'Hill Stations',
  catValleys: 'Valleys',
  catForests: 'Forests',
  catLakes: 'Lakes',
  catHiddenGems: 'Hidden Gems',

  regSouthIndia: 'South India',
  regWestIndia: 'West India',
  regNorthIndia: 'North India',
  regNortheastIndia: 'Northeast India',

  footerTagline:
    'Discover India in high-definition photography. Plan your journey with AI. Covering destinations across all 28 Indian states and 8 Union Territories with an extensible modular architecture prepared for worldwide expansion.',
  footerExplore: 'Explore',
  footerPlatform: 'Platform',
  footerAllDestinations: 'All Destinations',
  footerPlanJourney: 'Plan Your Journey',
  footerMapExplorer: 'Map Explorer',
  footerHiddenGems: 'Hidden Gems',
  footerAiPlanner: 'AI Travel Planner',
  footerMyJourneys: 'My Journeys',
  footerAdmin: 'Admin Management',
  footerDisclaimer:
    '© 2026 {brand}. Always verify opening hours and ticket rates on official tourism boards.',
  footerStorage: 'Storage: Firebase Auth & Supabase Postgres (guest browsing stored locally)',

  explorePageTitle: 'Explore destinations',
  suggestPlace: 'Suggest a place',
  plannerPageTitle: 'AI Travel Planner & Assistant',
  plannerPageSubtitle:
    'Generate personalised day-by-day itineraries grounded in our catalog, refine plans in natural language, or ask destination questions directly.',
  tabItineraryBuilder: 'Itinerary Builder',
  tabAiAssistant: 'AI Assistant',
  assistantTitle: 'AI Travel Assistant',
  assistantSubtitle:
    'Ask about Indian destinations, seasonal planning, hidden gems, or multi-day routes. Responses are matched with real TravelMate AI catalog links.',
  assistantGreeting:
    'Hello! I am TravelMate AI. Ask me about destinations across India, nearby sightseeing combinations, seasonal travel advice, budget ideas, or multi-day itineraries.',
  assistantPlaceholder: 'Ask anything about planning your next trip...',
  send: 'Send',
  clearChat: 'Clear chat',
  copy: 'Copy',
  copied: 'Copied',
  exploreLinksLabel: 'Explore:',
  draftingAdvice: 'Drafting travel advice...',
  aiDisclaimer:
    'AI suggestions are planning aids — verify opening hours, darshan slots, and ticket rates on official tourism boards.',
};
