import axios, { AxiosError } from "axios"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1"

const apiClient = axios.create({
	baseURL: API_URL,
	headers: {
		"Content-Type": "application/json",
	},
})

apiClient.interceptors.request.use((config) => {
	const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
	if (token) {
		config.headers.Authorization = `Bearer ${token}`
	}
	return config
})

apiClient.interceptors.response.use(
	(res) => res,
	(err: AxiosError) => {
		const responseData = err.response?.data as { error?: string } | undefined
		const message = responseData?.error || err.message || `Request failed ${err.response?.status}`
		return Promise.reject(new Error(message))
	}
)

export const api = {
	register: async (payload: { username: string; email: string; password: string }) => {
		const res = await apiClient.post("/auth/register", payload)
		return res.data
	},
	login: async (payload: { email: string; password: string }) => {
		const res = await apiClient.post("/auth/login", payload)
		return res.data
	},
  me: async () => {
    const res = await apiClient.get("/auth/me")
    return res.data
  },
  updatePublicKey: async (publicKey: string, encryptedPrivateKey?: string) => {
    const res = await apiClient.put("/auth/public-key", {
      public_key: publicKey,
      ...(encryptedPrivateKey ? { encrypted_private_key: encryptedPrivateKey } : {}),
    })
    return res.data
  },
	listUsers: async () => {
		const res = await apiClient.get("/users")
		return res.data
	},
	getUser: async (id: string) => {
		const res = await apiClient.get(`/users/${id}`)
		return res.data
	},
	createRoom: async (payload: { name: string; type: string; participants: string[] }) => {
		const res = await apiClient.post("/rooms", payload)
		return res.data
	},
	listRooms: async () => {
		const res = await apiClient.get("/rooms")
		return res.data
	},
	getRoom: async (id: string) => {
		const res = await apiClient.get(`/rooms/${id}`)
		return res.data
	},
	sendMessage: async (roomId: string, payload: { content: string; type: string; parent_message_id?: string }) => {
		const res = await apiClient.post(`/rooms/${roomId}/messages`, payload)
		return res.data
	},
	listMessages: async (roomId: string, before?: string) => {
		const params = before ? { before } : undefined
		const res = await apiClient.get(`/rooms/${roomId}/messages`, { params })
		console.log(res.data)
		return res.data
	},
	deleteMessage: async (roomId: string, messageId: string) => {
		const res = await apiClient.delete(`/rooms/${roomId}/messages/${messageId}`)
		return res.data
	},
}
