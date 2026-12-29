import type { CategoryMeta, TravelCollection } from '../types/domain';

export const APP_CONFIG = {
  brandName: 'TravelMate AI',
  tagline: 'Discover India in high-definition photography. Plan your journey with AI.',
  contactEmail: 'clnarasimha08@gmail.com',
  developerName: 'C L Narasimha',
  developerGithub: 'https://github.com/Clnarasimha-18',
  defaultCountry: 'India',
  apiBaseUrl: '/api',
  features: {
    aiPlanner: true,
    aiChatbot: true,
    mapExplorer: true,
    adminPanel: true,
    firebaseAuth: true,
    demoPersistence: false,
  },
} as const;

export const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Explore', to: '/explore' },
  { label: 'AI Planner', to: '/planner' },
  { label: 'Map', to: '/map' },
] as const;

export const NAV_GROUPS = [
  {
    label: 'Discover',
    items: [
      { label: 'Explore', to: '/explore' },
      { label: 'Map', to: '/map' },
    ],
  },
  {
    label: 'Plan',
    items: [
      { label: 'AI Planner', to: '/planner' },
      { label: 'Journey Planner', to: '/journey' },
    ],
  },
  {
    label: 'Collaborate',
    items: [
      { label: 'Friend Polls', to: '/polls' },
      { label: 'Group Trips', to: '/groups' },
    ],
  },
] as const;

export const DESTINATION_CATEGORIES: CategoryMeta[] = [
  {
    id: 'temples-spiritual',
    label: 'Temples & Spiritual',
    shortLabel: 'Temples',
    description: 'Sacred hilltop shrines, Dravidian gopurams, and heritage pilgrimage towns.',
  },
  {
    id: 'beaches-islands',
    label: 'Beaches & Islands',
    shortLabel: 'Beaches',
    description: 'Arabian Sea bays, coastal coves, and tranquil palm-lined stretches.',
  },
  {
    id: 'historical-monuments',
    label: 'Historical Monuments',
    shortLabel: 'Monuments',
    description: 'Architectural landmarks spanning Mughal, Vijayanagara, and Deccan eras.',
  },
  {
    id: 'forts-palaces',
    label: 'Forts & Palaces',
    shortLabel: 'Forts',
    description: 'Hilltop citadels, sea forts, and royal residences across India.',
  },
  {
    id: 'waterfalls',
    label: 'Waterfalls',
    shortLabel: 'Waterfalls',
    description: 'Monsoon cascades cutting through Western Ghats forests and gorges.',
  },
  {
    id: 'hill-stations',
    label: 'Hill Stations',
    shortLabel: 'Hill Stations',
    description: 'Misty tea estates, coffee slopes, and cool high-elevation retreats.',
  },
  {
    id: 'mountains-valleys',
    label: 'Mountains & Valleys',
    shortLabel: 'Valleys',
    description: 'Dramatic canyons, Himalayan passes, and scenic plateau viewpoints.',
  },
  {
    id: 'forests-parks',
    label: 'Forests & National Parks',
    shortLabel: 'Forests',
    description: 'Protected reserves, limestone caves, and biodiverse woodland trails.',
  },
  {
    id: 'lakes-rivers',
    label: 'Lakes & Rivers',
    shortLabel: 'Lakes',
    description: 'Backwater channels, serene highland lakes, and historic waterfronts.',
  },
  {
    id: 'hidden-gems',
    label: 'Hidden Gems',
    shortLabel: 'Hidden Gems',
    description: 'Lesser-known architectural wonders, gorges, and quiet valleys.',
  },
  {
    id: 'adventure',
    label: 'Adventure',
    shortLabel: 'Adventure',
    description: 'Trekking ridges, canyon vistas, and outdoor exploration routes.',
  },
  {
    id: 'museums',
    label: 'Museums & Film',
    shortLabel: 'Museums',
    description: 'Curated cultural archives, heritage studios, and living exhibitions.',
  },
  {
    id: 'attractions',
    label: 'Famous Attractions',
    shortLabel: 'Attractions',
    description: 'Iconic city landmarks and multi-experience cultural complexes.',
  },
  {
    id: 'wildlife',
    label: 'Wildlife Sanctuaries',
    shortLabel: 'Wildlife',
    description: 'Natural habitats known for native flora, birdlife, and safaris.',
  },
  {
    id: 'shopping',
    label: 'Shopping Districts',
    shortLabel: 'Shopping',
    description: 'Traditional bazaars, craft markets, and silk weaving quarters.',
  },
  {
    id: 'food-streets',
    label: 'Food Streets',
    shortLabel: 'Food',
    description: 'Historic culinary lanes celebrated for regional street food.',
  },
  {
    id: 'amusement-parks',
    label: 'Amusement & Theme Parks',
    shortLabel: 'Theme Parks',
    description: 'Family-friendly entertainment estates and studio destinations.',
  },
];

export const TRAVEL_COLLECTIONS: TravelCollection[] = [
  {
    id: 'sacred-south',
    title: 'Sacred Architecture of the South',
    subtitle: 'Andhra Pradesh · Telangana · Tamil Nadu',
    description: 'Trace carved granite corridors, hillside shrines, and UNESCO-recognized temple engineering.',
    filterParams: 'category=temples-spiritual',
    destinationIds: ['tirumala-temple', 'ramappa-temple', 'meenakshi-temple', 'srisailam'],
  },
  {
    id: 'deccan-forts',
    title: 'Citadels & Canyons of the Deccan',
    subtitle: 'Telangana · Andhra Pradesh · Karnataka',
    description: 'Acoustic stone ramparts, river gorges, and boulder-strewn imperial capitals.',
    filterParams: 'type=Heritage',
    destinationIds: ['golconda-fort', 'gandikota', 'hampi', 'charminar'],
  },
  {
    id: 'western-ghats-escape',
    title: 'Mist, Waterfalls & Coastal Bays',
    subtitle: 'Kerala · Karnataka · Goa',
    description: 'Pair cool plantation ridges with plunging monsoon falls and calm Arabian Sea coves.',
    filterParams: 'region=South+India',
    destinationIds: ['munnar', 'jog-falls', 'athirappilly-falls', 'baga-beach'],
  },
];

export function getCategoryLabel(categoryId: string): string {
  return DESTINATION_CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;
}

export function getCategoryShortLabel(categoryId: string): string {
  return DESTINATION_CATEGORIES.find((c) => c.id === categoryId)?.shortLabel ?? categoryId;
}
