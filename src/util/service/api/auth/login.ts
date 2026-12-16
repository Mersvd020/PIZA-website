export async function loginManul() {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        email: "merasd@gmail.com",
        password: "11111",
      }),
    });

    return res.json();
  } catch (err) {
    return err;
  }
}
