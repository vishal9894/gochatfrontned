export type SocketMessage = {
	type: string
	room_id?: string
	roomId?: string
	user_id?: string
	content?: string
	sender_name?: string
	message_id?: string
	parent_message_id?: string
	parent_content?: string
	parent_sender_name?: string
	created_at?: string
	read_by?: string[]
}

type SocketStatus = "connecting" | "connected" | "disconnected" | "error"

export class SocketClient {
	private socket: WebSocket | null = null
	private url: string
	private token: string = ""
	private userID: string = ""
	private reconnectAttempt = 0
	private maxReconnectDelay = 10000
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null
	private messageHandler: (msg: SocketMessage) => void = () => {}
	private closed = false
	private status: SocketStatus = "disconnected"
	private statusHandlers: Array<(status: SocketStatus) => void> = []
	private currentRoomId: string = ""
	private currentUserID: string = ""

	constructor(url: string) {
		this.url = url
	}

	onMessage(handler: (msg: SocketMessage) => void) {
		this.messageHandler = handler
	}

	onStatusChange(handler: (status: SocketStatus) => void) {
		this.statusHandlers.push(handler)
	}

	private setStatus(status: SocketStatus) {
		this.status = status
		this.statusHandlers.forEach((h) => h(status))
	}

	connect(token: string, userID: string) {
		this.token = token
		this.currentUserID = userID
		this.closed = false

		if (this.socket && this.socket.readyState === WebSocket.OPEN) {
			this.setStatus("connected")
			// Rejoin room if we were in one
			if (this.currentRoomId && this.currentUserID) {
				this.joinRoom(this.currentRoomId, this.currentUserID)
			}
			return
		}
		if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
			this.setStatus("connecting")
			return
		}

		this.setStatus("connecting")

		try {
			this.socket = new WebSocket(`${this.url}?token=${encodeURIComponent(token)}`)
		} catch (e) {
			this.setStatus("error")
			this.scheduleReconnect()
			return
		}

		this.socket.onopen = () => {
			this.reconnectAttempt = 0
			this.setStatus("connected")
			// Rejoin room if we were in one
			if (this.currentRoomId && this.currentUserID) {
				this.joinRoom(this.currentRoomId, this.currentUserID)
			}
		}

		this.socket.onmessage = (event) => {
			try {
				const msg = JSON.parse(event.data) as SocketMessage
				this.messageHandler(msg)
			} catch (e) {
				console.error("Bad socket message", e)
			}
		}

		this.socket.onclose = () => {
			this.setStatus("disconnected")
			if (this.closed) return
			this.scheduleReconnect()
		}

		this.socket.onerror = () => {
			this.setStatus("error")
			this.socket?.close()
		}
	}

	private scheduleReconnect() {
		const delay = Math.min(this.maxReconnectDelay, 1000 * Math.pow(2, this.reconnectAttempt))
		this.reconnectAttempt++
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
		this.reconnectTimer = setTimeout(() => {
			this.connect(this.token, this.userID)
		}, delay)
	}

	send(msg: object) {
		if (this.socket && this.socket.readyState === WebSocket.OPEN) {
			this.socket.send(JSON.stringify(msg))
		}
	}

	joinRoom(roomId: string, userID: string) {
		this.currentRoomId = roomId
		this.currentUserID = userID
		this.send({ type: "join_room", room_id: roomId, user_id: userID })
	}

	leaveRoom(roomId: string, userID: string) {
		this.send({ type: "leave_room", room_id: roomId, user_id: userID })
	}

	sendMessage(roomId: string, content: string, userID: string, parentMessageId?: string) {
		this.send({ type: "send_message", room_id: roomId, content, user_id: userID, parent_message_id: parentMessageId || "" })
	}

	typing(roomId: string, userID: string) {
		this.send({ type: "typing", room_id: roomId, user_id: userID })
	}

	setUserID(id: string) {
		this.userID = id
	}

	disconnect() {
		this.closed = true
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
		if (this.socket) {
			this.socket.close()
			this.socket = null
		}
		this.setStatus("disconnected")
	}
}
