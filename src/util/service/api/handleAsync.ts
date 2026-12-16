"use server"
import type { action_result } from "@/types/action_Result";
import toast_errorHandling from "@/util/hooks/errorHandling";
import { redirect } from "next/navigation";

export async function handleAsyncAction<T = any>(
  actionPromise: Promise<T>
): Promise<action_result> {
  try {
    const response = await actionPromise;

    // ApiClient throws on any non-2xx response. A resolved value is always a success.
    // Do not read a body `status` field as the HTTP status: booking responses contain
    // `"status": "pending"` and that is the booking status, not an HTTP code.
    return {
      success: true,
      status: 200,
      data: response,
    };
  } catch (error: any) {
    if (error?.status === 401) redirect("/login");
    return {
      success: false,
      status: error.status || 500,
      message: error.message || "unknown error",
      errors: error,
    };
  }
}
