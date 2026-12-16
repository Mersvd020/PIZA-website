export interface houseDetailProps{
  houseDetail:{
    id:number,
   capacity:number,
   bathrooms:number,
   parking:number,
   rooms:number,
   photos:string[],
   price:number,
   discounted_price:number,
   tags:"apartment" | "villa" | "house",
   tag_list?: string[],
   rate:number,
   caption:string,
   title?:string
   address?:string
   sellerId?: number,
   sellerName?:string | undefined
   last_updated?:string
   favoriteId?: number | null
   transaction_type?: "mortgage" | "rental" | "reservation" | "direct_purchase" | "direct purchase" | "sell",
   location?: string,
   location_id?: number | null,
   lat?: number,
   lng?: number,
   categories?: string[] | null,
   yard_type?: string | null,
   num_comments?: number,
   isFavorite?: boolean,
   }
}
