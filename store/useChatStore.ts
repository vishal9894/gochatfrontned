import { create } from "zustand"
import type { User } from "./useAuthStore"

export type Room = {
	id: string
	name: string
	type: string
	participants: string[]
	created_by: string
	avatar_url?: string
	last_message_at: string
	created_at: string
}

export type Message = {
	id: string
	room_id: string
	sender_id: string
	sender_name?: string
	content: string
	type: string
	parent_message_id?: string
	parent_content?: string
	parent_sender_name?: string
	read_by?: string[]
	created_at: string
}

type ChatState = {
	rooms: Room[]
	users: User[]
	messages: Record<string, Message[]>
	activeRoomId: string | null
	typingUsers: Record<string, string[]>
	setRooms: (rooms: Room[]) => void
	setUsers: (users: User[]) => void
	setActiveRoomId: (id: string | null) => void
	setMessages: (roomId: string, messages: Message[]) => void
	addMessage: (msg: Message) => void
	addTyping: (roomId: string, userId: string) => void
	clearTyping: (roomId: string, userId: string) => void
	reset: () => void
}

export const useChatStore = create<ChatState>((set, get) => ({
	rooms: [],
	users: [],
	messages: {},
	activeRoomId: null,
	typingUsers: {},
	setRooms: (rooms) => set({ rooms }),
	setUsers: (users) => set({ users }),
	setActiveRoomId: (id) => set({ activeRoomId: id }),
	setMessages: (roomId, messages) =>
		set((s) => ({ messages: { ...s.messages, [roomId]: messages } })),
	addMessage: (msg) =>
		set((s) => ({
			messages: { ...s.messages, [msg.room_id]: [...(s.messages[msg.room_id] || []), msg] },
		})),
	addTyping: (roomId, userId) =>
		set((s) => {
			const list = s.typingUsers[roomId] || []
			if (list.includes(userId)) return s
			return { typingUsers: { ...s.typingUsers, [roomId]: [...list, userId] } }
		}),
	clearTyping: (roomId, userId) =>
		set((s) => {
			const list = (s.typingUsers[roomId] || []).filter((u) => u !== userId)
			const typingUsers = { ...s.typingUsers }
			if (list.length === 0) delete typingUsers[roomId]
			else typingUsers[roomId] = list
			return { typingUsers }
		}),
	reset: () =>
		set({ rooms: [], users: [], messages: {}, activeRoomId: null, typingUsers: {} }),
}))
