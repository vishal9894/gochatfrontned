import { create } from "zustand"

export type User = {
	id: string
	username: string
	email?: string
	avatar_url?: string
	public_key?: string
	encrypted_private_key?: string
}

type AuthState = {
	user: User | null
	token: string | null
	hydrated: boolean
	setUser: (user: User | null) => void
	setToken: (token: string | null) => void
	setHydrated: (hydrated: boolean) => void
	logout: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
	user: null,
	token: null,
	hydrated: false,
	setUser: (user) => set({ user }),
	setToken: (token) => set({ token }),
	setHydrated: (hydrated) => set({ hydrated }),
	logout: () => {
		if (typeof window !== "undefined") localStorage.removeItem("token")
		set({ user: null, token: null })
	},
}))
