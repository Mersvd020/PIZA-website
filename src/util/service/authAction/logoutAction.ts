"use server"

import { removeToken } from "../api/token";
import type { action_result } from "@/types/action_Result";
import {Api} from "@/util/service/api"
import { handleAsyncAction } from "../api/handleAsync";


export default async function logout_handler(prevState:action_result):Promise<action_result>{

  const api = await Api();
  // Best effort: tell the backend to clear the refresh token. Local cookies are removed regardless.
  await handleAsyncAction(api.auth.logout());

  const response = await removeToken();

  return {
     success:true,
     status:200,
     message:"logout successfully",
     data:response
  };

}
