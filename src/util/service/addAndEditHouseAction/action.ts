'use server'

import type { StepActionState, AccumulatedData } from "@/types/dashboard/houseManagmentType/type";

import  {Api} from "@/util/service/api"
import { handleAsyncAction } from "../api/handleAsync";

function parsePrev(formData: FormData): AccumulatedData {
  const raw = formData.get("_prev");
  if (!raw || typeof raw !== "string") return {};
  try {
    return JSON.parse(raw) as AccumulatedData;
  } catch {
    return {};
  }
}

function getString(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function getNumber(formData: FormData, key: string): number {
  return Number(getString(formData, key)) || 0;
}


type transaction_type = "rental" | "mortgage" | "reservation" |"direct_purchase"; // deal type rental or direcet_purchase or ...     
type categories = "apartment" | "villa" | "house" | "land" | "commercial"; //buildingType commercial or residential or can be apartment or else

export async function step1Action(
  _prevState: any,
  formData: FormData
): Promise<StepActionState> {
  const prev    = parsePrev(formData);
  const title   = getString(formData, "title");
  const price   = getString(formData, "price");
  const capacity= getNumber(formData, "capacity");
  const transaction_type = formData.get("transaction_type") as transaction_type;
  const category= getString(formData,"category") ;
  const propertyType= getString(formData,"propertyType");
  const caption = getString(formData, "caption");
  
   const categories = [category,propertyType]

  return {
    ok: true,
    errors: {},
    data: {
      ...prev,
      title,
      price,
      capacity,
      transaction_type,
      categories,
      caption,
    },
  };
}


export async function step2Action(
  _prevState: any,
  formData: FormData
): Promise<StepActionState> {
  const prev = parsePrev(formData);
  const address = getString(formData, "address");
  const lat  = getNumber(formData, "lat");
  const lng  = getNumber(formData, "lng");
   
   const location = [{lat:lat,lng:lng}];
  
  return {
    ok: true,
    errors: {},
    data: {
      ...prev,
      address,
      lat,
      lng,
      location
    },
  };
}

type yardType = "Private yard" | "Shared yard" | "Backyard" | "No yard";

export async function step3Action(
  _prevState: any,
  formData: FormData
): Promise<StepActionState> {
  const prev   = parsePrev(formData);
  const rooms   = getNumber(formData, "rooms");
  const bathrooms = getNumber(formData, "bathrooms");
  const parking   = getNumber(formData,"parking");
  const yard_type = formData.get("yard_type") as yardType ;
  
  let tags: string[] = [];
  try {
    tags = JSON.parse(getString(formData, "tags") || "[]");
  } catch {
    tags = [];
  }


  return {
    ok: true,
    errors: {},
    data: {
      ...prev,
      rooms,
      bathrooms,
      parking,
      yard_type,
      tags,
    },
  };
}

export async function step4Action(
  _prevState:any,
  formData: FormData
): Promise<StepActionState> {
  const prev           = parsePrev(formData);
  const photos = formData.getAll("photos") as File[];
  
  return {
    ok: true,
    errors: {},
    data: {
      ...prev,
      photos
    },
  };
}

export async function submitAction(
  _prevState: any,
  formData: FormData
): Promise<any> {
  const mode    = getString(formData, "mode");      
  const houseId = getString(formData, "houseId");   

  let body: AccumulatedData
  try {
    body = JSON.parse(getString(formData, "_data"))
  } catch {
    return {success:false,data:{}}
  }

  // Photos are files. They cannot travel inside the JSON body.
  // Send them separately to POST /api/houses/upload/photos/:id (multipart field "photos").
  const photos = formData
    .getAll("photos")
    .filter((f): f is File => f instanceof File && f.size > 0);

  const { photos: _ignoredPhotos, ...houseBody } = body ?? {};
  void _ignoredPhotos;

  const api = await Api();

  if(mode === "add"){
     const responseA = await handleAsyncAction(api.HouseManageApi.AddHouse(houseBody as AccumulatedData));
     if (!responseA?.success) return responseA;

     const createdId = responseA?.data?.id;
     if (createdId && photos.length > 0) {
       const uploadRes = await handleAsyncAction(
         api.HouseManageApi.uploadPhotoHouse(Number(createdId), photos)
       );
       if (!uploadRes?.success) return uploadRes;
     }
     return responseA;
  }else{
       const id = Number(houseId);
       const response = await handleAsyncAction(api.HouseManageApi.EditHouse(id, houseBody as AccumulatedData));
       if (!response?.success) return response;

       if (photos.length > 0) {
         const uploadRes = await handleAsyncAction(
           api.HouseManageApi.uploadPhotoHouse(id, photos)
         );
         if (!uploadRes?.success) return uploadRes;
       }
       return response;
  }
 
}


export  async function removeAction( _prevState: any,formData:FormData):Promise<any>{

  const id = getNumber(formData,"id");

  const api = await Api();
  const remove = await handleAsyncAction(api.HouseManageApi.removeHouse(id));

  return remove;


}

export async function statusAction(_prevState: any, formData: FormData): Promise<any> {
  const id = getNumber(formData, "id");
  const status = getString(formData, "status") === "inactive" ? "inactive" : "active";

  const api = await Api();
  return handleAsyncAction(api.HouseManageApi.updateHouseStatus(id, status));
}
