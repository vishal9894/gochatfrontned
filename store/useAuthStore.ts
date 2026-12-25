import { create } from "zustand"

export type User = {
	id: string
	username: string
	email?: string
	avatar_url?: string
}

type AuthState = {
	user: User | null
	token: string | null
	setUser: (user: User | null) => void
	setToken: (token: string | null) => void
	logout: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
	user: null,
	token: null,
	setUser: (user) => set({ user }),
	setToken: (token) => set({ token }),
	logout: () => {
		if (typeof window !== "undefined") localStorage.removeItem("token")
		set({ user: null, token: null })
	},
}))
