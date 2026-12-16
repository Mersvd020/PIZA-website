export interface sameHouseProps {
  id: number;
  title: string;
  address: string;
  photos: string[] | string | null;
  rate: string | number;
  discounted_price: string | number | null;
  price: string | number;
  tags: string;
  last_updated: string;
  capacity: number;
  location: string;
  categories: string[] | null;
  bathrooms: number;
  parking: number;
  rooms: number;
  yard_type: string | null;
  num_comments: number;
  discount_id: number | null;
  transaction_type: "rental" | "mortgage" | "reservation" | "direct_purchase" | "direct purchase" | "sell";
  sellerId: number;
  sellerName: string;
  caption: string;
  bookings: number;
  favoriteId: number | null;
  isFavorite: boolean;
}
