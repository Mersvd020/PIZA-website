"use server"

import { Api } from ".."
import { handleAsyncAction } from "../handleAsync"


export  async function contactUS (prevState:any,formData:FormData):Promise<any>{

    const message = formData.get("message") as string;
    const email = (formData.get("email") as string | null)?.trim() || undefined;
    const fullname = (formData.get("fullname") as string | null)?.trim() || undefined;

    const data ={
        title:message,
        message:message,
        ...(email ? { email } : {}),
        ...(fullname ? { fullname } : {}),
    }

    const api = await Api();
    const response = await handleAsyncAction(api.contactUs.contactUs(data));

    return response;
}