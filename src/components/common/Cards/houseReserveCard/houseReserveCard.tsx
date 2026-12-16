'use client'
import type { houseCardReserveProps } from "@/types/HouseCardType/houseCard-Type"
import Link from "next/link"
import Image from "next/image"
import bed from '@/assets/Images/common/HouseCard/bed.png'
import locations from '@/assets/Images/common/HouseCard/location.png'
import parkings from '@/assets/Images/common/HouseCard/parking.png'
import bath from '@/assets/Images/common/HouseCard/bath.png'
import hayat from '@/assets/Images/common/HouseCard/hayatdarad.png'
import persons from '@/assets/Images/common/HouseCard/persons.png'
import { toPersianFormat } from "@/util/helper/persianFormat"
import { redirect } from "next/navigation"

import { useRouter,useSearchParams } from "next/navigation";
import {useState} from "react";

import { isoToPersianDate } from "@/util/helper/persianFormat"
import { firstImage } from "@/util/helper/imageUrl"

export default function HouseCard ({
id,
title,
address,
photos,
rate,
discounted_price,
price,
tags,
last_updated,
capacity,
location,
categories,
bathrooms,
parking,
rooms,
room,
yard_type,
num_comments,
discount_id,
transaction_type,
sellerId,
sellerName,
caption,
bookings,
favoriteId,
isFavorite,
checkInDate,
checkOutDate
}:houseCardReserveProps) {

    
  const roomCount = rooms ?? room ?? 0;
  const photo = firstImage(photos);
  const Price = Number(price);
  const DisCountPrice = Number(discounted_price);

  const discount = Math.floor(((Price-DisCountPrice)/Price)*100);


    return (
    <div>
        <div className="
        w-[80%] mx-auto
        flex flex-col items-center
        px-2   relative
      ">
        
        <img
          src={photo || "/image/Home-pic.png"}
          alt={title}
          className="object-cover w-full h-[300px]  rounded-[16px] mt-2"
        />

        <div className="text-right w-full flex flex-col gap-2">

          <h3 className="font-bold  text-[15px] max-md:text-[20px] mt-1">
            {title}
          </h3>

          <div className="text-sm text-gray-500 flex flex-row gap-2 justify-start">
           <Image src={locations} className="h-5 w-5" alt='loc bede' height={20} width={20}/> {address}
          </div>

          <div className="flex flex-row items-center whitespace-nowrap justify-between max-md:text-[15px] text-sm border-zinc-300 border-t pt-1">
            {roomCount > 0&&
            <div className='flex flex-row items-center border-l px-1 border-zinc-300' dir='ltr'>
              {toPersianFormat(roomCount)} خواب <Image src={bed} alt='bed' height={20} width={20}/>
            </div>}
            {bathrooms >0 &&
            <div  className='flex flex-row items-center  border-l px-1 border-zinc-300' dir='ltr'>
              {toPersianFormat(bathrooms)} حمام<Image src={bath} alt='bebat' height={20} width={20}/>
            </div>}
            
            {/* {yard_type  &&
            <div className='flex flex-row items-center border-l px-1  border-zinc-300' dir='ltr'>
              {yard_type === null ? "شخصی" : yard_type} <Image src={hayat} alt='bed' height={20} width={20}/>
            </div>} */}

            {parking >0 &&
            <div  className='flex flex-row items-center border-l px-1 border-zinc-300' dir='ltr'>
              {toPersianFormat(parking)} پارکینگ<Image src={parkings} alt='park' height={20} width={20}/>
            </div>}
            
            {capacity >0 &&
            <div  className='flex flex-row items-center border-l px-1 border-zinc-300' dir='ltr'>
              {toPersianFormat(capacity)} نفر<Image src={persons} alt='park' height={20} width={20}/>
            </div>}
          </div>

           <div className="flex flex-col gap-2  text-[13px] p-2">
              <div className=" text-[gray]/90 flex flex-row items-center justify-between">
              <span>تاریخ ورود:</span>
                <span>{isoToPersianDate(checkInDate)}</span>
                
              </div>

              <div className=" text-[gray]/90  flex flex-row items-center justify-between">
              <span>تاریخ خروج:</span>
                <span>{isoToPersianDate(checkOutDate)}</span>
                
              </div>

            </div>

          <div dir="ltr" className="pt-1 py-2 flex flex-row items-center justify-between max-md:text-[15px] text-sm whitespace-nowrap">
           
            {discounted_price ? (
              <>
              <div className=' text-white text-[12px] max-md:text-[15px] px-2 py-1 bg-red-600 rounded-[16px]'>{toPersianFormat(discount)}%</div>
              <div dir="rtl" className="font-bold text-[15ox] text-black">
                  {toPersianFormat(discounted_price)} <span className="text-sm font-normal">تومان</span>
                </div>
                / 
                <span dir="rtl" className="relative inline-block text-zinc-400 opacity-80 text-[15px] max-md:text-[15px] mb-1">
                 
                  <span className="absolute left-[-5%] right-[-5%] top-1/2 h-[1.5px] bg-red-500 -rotate-6" />
                   {toPersianFormat(price)} تومان
                </span>
              
              
              </>
            ) : (
              <div className="font-bold text-[15px] w-full max-md:text-[15px]
               text-black flex flex-row justify-end gap-1 items-center">
               <span className="text-sm font-normal">تومان</span> {toPersianFormat(price)} 
              </div>
            )}
          </div>
        </div>
        <button onClick={()=>redirect(`/houseListReservePage`)} className="bg-[#586CFF] py-3 w-full rounded-[16px] text-[white] font-medium text-center">تغییر خانه</button>
      </div>
      
    </div>
  )
}