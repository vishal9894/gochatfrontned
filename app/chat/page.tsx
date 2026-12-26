"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useAuthStore } from "@/store/useAuthStore"
import { LoadingScreen } from "@/components/ui/LoadingScreen"
import { useChatStore, type Message } from "@/store/useChatStore"
import { api } from "@/lib/api"
import { SocketClient, type SocketMessage } from "@/lib/socket"
import { requestNotificationPermission, showNotification } from "@/lib/notifications"
import { useRouter } from "next/navigation"
import EmojiPicker from "emoji-picker-react"
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  Users,
  X,
  LogOut,
  Wifi,
  WifiOff,
  LoaderCircle,
} from "lucide-react"

export default function ChatPage() {
  const router = useRouter()

  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const logout = useAuthStore((s) => s.logout)

  const rooms = useChatStore((s) => s.rooms)
  const setRooms = useChatStore((s) => s.setRooms)
  const setUsers = useChatStore((s) => s.setUsers)
  const activeRoomId = useChatStore((s) => s.activeRoomId)
  const setActiveRoomId = useChatStore((s) => s.setActiveRoomId)
  const allMessages = useChatStore((s) => s.messages)
  const addMessage = useChatStore((s) => s.addMessage)
  const allTypingUsers = useChatStore((s) => s.typingUsers)
  const addTyping = useChatStore((s) => s.addTyping)

  const messages = useMemo(
    () => allMessages[activeRoomId || ""] || [],
    [allMessages, activeRoomId]
  )

  const typingUsers = useMemo(
    () => allTypingUsers[activeRoomId || ""] || [],
    [allTypingUsers, activeRoomId]
  )

  const [allUsers, setAllUsers] = useState<
    { id: string; username: string; public_key?: string }[]
  >([])

  const typingSenderName = useMemo(() => {
    if (typingUsers.length === 0) return ""
    const senderId = typingUsers[0]
    return allUsers.find((u) => u.id === senderId)?.username || "Someone"
  }, [typingUsers, allUsers])

  const [initializing, setInitializing] = useState(true)
  const [showUserPicker, setShowUserPicker] = useState(false)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    id: string
    x: number
    y: number
  } | null>(null)

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null)
  const [socketStatus, setSocketStatus] = useState<
    "connecting" | "connected" | "disconnected" | "error"
  >("disconnected")

  const [chatSearch, setChatSearch] = useState("")
  const [userSearch, setUserSearch] = useState("")
  const [messageInput, setMessageInput] = useState("")
  const [keySyncMode, setKeySyncMode] = useState<"none" | "backup" | "restore">("none")
  const [syncPassword, setSyncPassword] = useState("")
  const [syncError, setSyncError] = useState("")
  const [syncingKeys, setSyncingKeys] = useState(false)
  const [keySyncVersion, setKeySyncVersion] = useState(0)

  const socketRef = useRef<SocketClient | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const unreadRef = useRef(0)
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const refreshRoomMessagesRef = useRef<(() => void) | null>(null)

  const pendingMessagesRef = useRef<
    Array<{
      content: string
      roomId: string
      userId: string
      parentId?: string
    }>
  >([])

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [])

  const hydrated = useAuthStore((s) => s.hydrated)
  useEffect(() => {
    if (!hydrated) return
    if (!token) router.replace("/login")
  }, [hydrated, token, router])

  useEffect(() => {
    if (!token || !user?.id) return
    let mounted = true

    async function init() {
      try {
        const [usersRes, roomsRes] = await Promise.all([
          api.listUsers(),
          api.listRooms(),
        ])

        const usersList = (usersRes.users || []).filter(
          (u: { id: string; username: string }) => u.id !== user?.id
        )

        if (!mounted) return

        setAllUsers(usersList)
        setUsers(usersList)

        const roomList = roomsRes.rooms || []
        setRooms(roomList)

        // Do not auto-select a room; show splash by default
      } catch (e) {
        console.error("Failed to load initial data", e)
      } finally {
        if (mounted) setInitializing(false)
      }
    }

    init()

    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id])

  useEffect(() => {
    const roomId = activeRoomId
    if (!roomId || !user?.id || !token) return
    const currentUser = user

    unreadRef.current = 0
    document.title = "ChatApp"

    async function getPrivateKey() {
      const { ensureUserKeys, getStoredPrivateKey } = await import("@/lib/crypto")
      let priv = getStoredPrivateKey(currentUser.id)
      if (!priv) {
        const keys = await ensureUserKeys(currentUser, api.updatePublicKey)
        priv = keys.privateKey
      }
      return priv
    }

    async function loadMessages(rid: string) {
      try {
        const [msgs, priv] = await Promise.all([
          api.listMessages(rid),
          getPrivateKey(),
        ])
        const list = msgs.messages || []
        const { decryptIfNeeded } = await import("@/lib/crypto")
        const decrypted = await Promise.all(
          list.map(async (m: Message) => ({
            ...m,
            content: await decryptIfNeeded(m.content, priv),
            parent_content: m.parent_content
              ? await decryptIfNeeded(m.parent_content, priv)
              : m.parent_content,
          }))
        )
        useChatStore.setState({
          messages: { ...useChatStore.getState().messages, [rid]: decrypted },
        })
      } catch (e) {
        console.error("Failed to load messages", e)
      }
    }

    loadMessages(roomId)
    refreshRoomMessagesRef.current = () => loadMessages(roomId)

    const wsUrl =
      process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080/api/v1/ws"

    const socket = new SocketClient(wsUrl)
    socket.setUserID(user.id)
    let connectedBefore = false

    socket.onStatusChange((status) => {
      setSocketStatus(status)

      if (status === "connected") {
        while (pendingMessagesRef.current.length > 0) {
          const pending = pendingMessagesRef.current.shift()
          if (pending) {
            socket.sendMessage(
              pending.roomId,
              pending.content,
              pending.userId,
              pending.parentId
            )
          }
        }
        socket.joinRoom(roomId, user.id)
        if (connectedBefore) {
          loadMessages(roomId)
        }
        connectedBefore = true
      }
    })

    socket.onMessage(async (msg: SocketMessage) => {
      if (msg.type === "message" && msg.room_id === roomId) {
        const rawContent = msg.content || ""
        const rawParentContent = msg.parent_content || ""
        const priv = await getPrivateKey()
        const { decryptIfNeeded } = await import("@/lib/crypto")
        const [decryptedContent, decryptedParentContent] = await Promise.all([
          decryptIfNeeded(rawContent, priv),
          rawParentContent ? decryptIfNeeded(rawParentContent, priv) : Promise.resolve(""),
        ])

        const full: Message = {
          id: msg.message_id || "",
          room_id: msg.room_id || "",
          sender_id: msg.user_id || "",
          sender_name: msg.sender_name || "",
          content: decryptedContent,
          type: "text",
          parent_message_id: msg.parent_message_id || "",
          parent_content: decryptedParentContent,
          parent_sender_name: msg.parent_sender_name || "",
          created_at: msg.created_at || new Date().toISOString(),
        }

        if (full.sender_id === currentUser.id) {
          const currentMsgs = useChatStore.getState().messages[roomId] || []
          let removedTemp = false
          const nextMsgs = currentMsgs.filter((m) => {
            if (m.id === full.id) return false
            if (!removedTemp && m.id.startsWith("temp-") && m.content === full.content) {
              removedTemp = true
              return false
            }
            return true
          })
          useChatStore.setState({
            messages: {
              ...useChatStore.getState().messages,
              [roomId]: nextMsgs.concat(full),
            },
          })
        } else {
          const currentMsgs = useChatStore.getState().messages[roomId] || []
          if (!currentMsgs.some((m) => m.id === full.id)) {
            addMessage(full)
          }

          if (document.visibilityState !== "visible") {
            unreadRef.current += 1
            document.title = `(${unreadRef.current}) New message`

            if (notificationsEnabled) {
              const room = rooms.find((r) => r.id === roomId)
              showNotification({
                roomId: full.room_id,
                roomName: room?.name || "Chat",
                senderName: full.sender_name || "Someone",
                content: full.content,
                messageId: full.id,
              })
            }
          }
        }

        scrollToBottom()
      } else if (msg.type === "typing") {
        const from = msg.user_id
        if (from && from !== user.id && msg.room_id === roomId) {
          addTyping(msg.room_id, from)
        }
      } else if (msg.type === "deleted") {
        useChatStore.setState({
          messages: {
            ...useChatStore.getState().messages,
            [roomId]: (useChatStore.getState().messages[roomId] || []).map(
              (m) =>
                m.id === msg.message_id
                  ? { ...m, content: "This message was deleted" }
                  : m
            ),
          },
        })
      }
    })

    socket.connect(token, user.id)
    socket.joinRoom(roomId, user.id)
    socketRef.current = socket

    return () => {
      refreshRoomMessagesRef.current = null
      socket.leaveRoom(roomId, user.id)
      socket.disconnect()
      socketRef.current = null

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId, user?.id, token, keySyncVersion])

  useEffect(() => {
    if (!user?.id) {
      setKeySyncMode("none")
      return
    }
    import("@/lib/crypto").then(({ getStoredPublicKey, getStoredPrivateKey }) => {
      const localPub = getStoredPublicKey(user.id)
      const localPriv = getStoredPrivateKey(user.id)
      if (user.encrypted_private_key) {
        if (!localPriv || !localPub || (user.public_key && localPub !== user.public_key)) {
          setKeySyncMode("restore")
        } else {
          setKeySyncMode("none")
        }
      } else if (localPriv && localPub) {
        setKeySyncMode("backup")
      } else {
        setKeySyncMode("none")
      }
    })
  }, [user?.id, user?.public_key, user?.encrypted_private_key, keySyncVersion])

  useEffect(() => {
    scrollToBottom()
  }, [messages.length, scrollToBottom])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        unreadRef.current = 0
        document.title = "ChatApp"
        refreshRoomMessagesRef.current?.()
      }
    }

    const closeOutside = (e: MouseEvent) => {
      if (
        contextMenuRef.current &&
        !contextMenuRef.current.contains(e.target as Node)
      ) {
        setContextMenu(null)
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange)
    document.addEventListener("mousedown", closeOutside)

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange)
      document.removeEventListener("mousedown", closeOutside)
    }
  }, [])

  const myId = user?.id
  const activeRoom = rooms.find((r) => r.id === activeRoomId)

  const otherParticipant =
    activeRoom?.type === "direct"
      ? activeRoom.participants.find((p) => p !== myId)
      : null

  const otherUser = otherParticipant
    ? allUsers.find((u) => u.id === otherParticipant)
    : null

  const activeChatName = otherUser?.username || activeRoom?.name || "Conversation"

  const filteredRooms = rooms.filter((room) => {
    const isDirect = room.type === "direct"
    const participantId = isDirect
      ? room.participants.find((p) => p !== myId)
      : null
    const participant = participantId
      ? allUsers.find((u) => u.id === participantId)
      : null
    const name = isDirect ? participant?.username : room.name
    return name?.toLowerCase().includes(chatSearch.toLowerCase())
  })

  const filteredUsers = allUsers.filter((u) =>
    u.username.toLowerCase().includes(userSearch.toLowerCase())
  )

  function openChat(roomId: string) {
    setActiveRoomId(roomId)
    setMobileSidebarOpen(false)
    setReplyTo(null)
    setShowEmojiPicker(false)
  }

  async function createDirectChat(targetUserId: string) {
    if (!user?.id) return

    const existing = rooms.find(
      (r) =>
        r.type === "direct" &&
        r.participants.includes(user.id) &&
        r.participants.includes(targetUserId)
    )

    if (existing) {
      setActiveRoomId(existing.id)
      setShowUserPicker(false)
      setMobileSidebarOpen(false)
      return
    }

    try {
      const targetUser = allUsers.find((u) => u.id === targetUserId)
      const room = await api.createRoom({
        name: targetUser ? `Direct with ${targetUser.username}` : "Direct Chat",
        type: "direct",
        participants: [targetUserId],
      })

      setRooms([room, ...useChatStore.getState().rooms])
      setActiveRoomId(room.id)
      setShowUserPicker(false)
      setMobileSidebarOpen(false)
    } catch (e) {
      console.error("Failed to create direct room", e)
    }
  }

  function replyToMessage(msg: Message) {
    setReplyTo(msg)
    setShowEmojiPicker(false)
    setContextMenu(null)
  }

  async function deleteMessage(messageId: string) {
    if (!activeRoomId) return
    setDeletingMessageId(messageId)

    try {
      await api.deleteMessage(activeRoomId, messageId)
      socketRef.current?.send({
        type: "deleted",
        room_id: activeRoomId,
        message_id: messageId,
        user_id: user?.id,
      })
      setDeletingMessageId(null)
    } catch (e) {
      setDeletingMessageId(null)
      console.error("Failed to delete message", e)
    }
  }

  function handleTyping() {
    const roomId = activeRoomId
    if (!user?.id || !roomId) return

    socketRef.current?.typing(roomId, user.id)

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }

    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.typing(roomId, user.id)
    }, 2000)
  }

  async function handleKeySync(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!user?.id || !syncPassword) return
    setSyncError("")
    setSyncingKeys(true)
    try {
      const { decryptPrivateKeyBackup, ensureUserKeys, storeKeys } = await import("@/lib/crypto")
      if (keySyncMode === "restore" && user.encrypted_private_key) {
        const restored = await decryptPrivateKeyBackup(user.encrypted_private_key, syncPassword)
        await storeKeys(restored.privateKey, restored.publicKey, user.id)
        if (user.public_key !== restored.publicKey) {
          await api.updatePublicKey(restored.publicKey)
        }
        useAuthStore.setState({ user: { ...user, public_key: restored.publicKey } })
      } else {
        const res = await ensureUserKeys(user, api.updatePublicKey, syncPassword)
        useAuthStore.setState({
          user: {
            ...user,
            ...(res.publicKey ? { public_key: res.publicKey } : {}),
            ...(res.encryptedPrivateKey ? { encrypted_private_key: res.encryptedPrivateKey } : {}),
          },
        })
      }
      setSyncPassword("")
      setKeySyncMode("none")
      setKeySyncVersion((v) => v + 1)
    } catch {
      setSyncError("Incorrect password or failed to sync encryption key")
    } finally {
      setSyncingKeys(false)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const content = messageInput.trim()
    if (!content || !user?.id || !activeRoomId) return

    const replySnapshot = replyTo
    const { encryptMessage, ensureUserKeys, getStoredPublicKey } = await import("@/lib/crypto")

    let selfKey = getStoredPublicKey(user.id)
    if (!selfKey) {
      const keys = await ensureUserKeys(user, api.updatePublicKey)
      selfKey = keys.publicKey
    }
    if (user.encrypted_private_key && user.public_key) {
      selfKey = user.public_key
    }

    const participantIds = (activeRoom?.participants || []).filter((p) => p !== user.id)
    let latestUsers = allUsers
    const missingRecipientKey = participantIds.some((pid) => {
      const found = latestUsers.find((u) => u.id === pid)
      return !found || !found.public_key
    })

    if (missingRecipientKey) {
      try {
        const usersRes = await api.listUsers()
        const refreshed = (usersRes.users || []).filter(
          (u: { id: string; username: string; public_key?: string }) => u.id !== user.id
        )
        latestUsers = refreshed
        setAllUsers(refreshed)
        setUsers(refreshed)
      } catch (err) {
        console.error("Failed to refresh recipient public keys", err)
      }
    }

    const recipientKeys = participantIds
      .map((pid) => latestUsers.find((u) => u.id === pid)?.public_key)
      .filter(Boolean) as string[]

    let sendContent = content
    if (recipientKeys.length > 0) {
      const keys = [selfKey, ...recipientKeys].filter(Boolean) as string[]
      try {
        sendContent = await encryptMessage(content, keys)
      } catch (err) {
        console.error("encrypt failed", err)
      }
    } else {
      console.warn("Recipient public key not available; sending unencrypted message")
    }

    const optimisticMsg: Message = {
      id: `temp-${Date.now()}`,
      room_id: activeRoomId,
      sender_id: user.id,
      sender_name: user.username,
      content,
      type: "text",
      parent_message_id: replySnapshot?.id,
      parent_content: replySnapshot?.content,
      parent_sender_name: replySnapshot?.sender_name,
      created_at: new Date().toISOString(),
    }

    addMessage(optimisticMsg)
    scrollToBottom()

    const socket = socketRef.current

    if (socket && socketStatus === "connected") {
      socket.sendMessage(activeRoomId, sendContent, user.id, replySnapshot?.id)
    } else {
      pendingMessagesRef.current.push({
        content: sendContent,
        roomId: activeRoomId,
        userId: user.id,
        parentId: replySnapshot?.id,
      })
      if (token) socket?.connect(token, user.id)
    }

    setMessageInput("")
    setReplyTo(null)
    setShowEmojiPicker(false)
  }

  function handleEmojiClick(emoji: { emoji: string }) {
    setMessageInput((prev) => prev + emoji.emoji)
    setShowEmojiPicker(false)
  }

  function openContextMenu(e: React.MouseEvent, messageId: string) {
    e.preventDefault()
    setContextMenu({
      id: messageId,
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 110),
    })
    setShowEmojiPicker(false)
  }

  function signOut() {
    logout()
    router.replace("/login")
  }

  // Group consecutive messages from same sender for WhatsApp-style grouping
  const groupedMessages = useMemo(() => {
    return messages.map((m, i) => {
      const prev = messages[i - 1]
      const next = messages[i + 1]
      const sameSenderAsPrev = prev && prev.sender_id === m.sender_id
      const sameSenderAsNext = next && next.sender_id === m.sender_id
      return {
        message: m,
        isFirstInGroup: !sameSenderAsPrev,
        isLastInGroup: !sameSenderAsNext,
      }
    })
  }, [messages])

  if (!hydrated || !token || (!user && initializing)) {
    return <LoadingScreen subtitle="Loading your conversations..." />
  }

  return (
    <div className="h-[100dvh] overflow-hidden bg-[#f1f5f9] ">
      <style jsx global>{`
        @keyframes chatFadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes chatPop {
          from { opacity: 0; transform: scale(.97) translateY(6px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .chat-shell { animation: chatFadeUp .45s ease both; }
        .chat-list-item { animation: chatFadeUp .28s ease both; }
        .message-row { animation: chatPop .22s ease both; }

        /* WhatsApp-style bubble tail */
        .bubble-mine-first::before {
          content: "";
          position: absolute;
          top: 0;
          right: -8px;
          width: 0;
          height: 0;
          border-top: 10px solid #dcf8c6;
          border-right: 10px solid transparent;
        }
        .bubble-other-first::before {
          content: "";
          position: absolute;
          top: 0;
          left: -8px;
          width: 0;
          height: 0;
          border-top: 10px solid #ffffff;
          border-left: 10px solid transparent;
        }

        .message-bubble { transition: transform .15s ease, box-shadow .15s ease; }
        .message-bubble:hover { box-shadow: 0 4px 14px rgba(15,23,42,.10); }

        @media (prefers-reduced-motion: reduce) {
          .chat-shell, .chat-list-item, .message-row, .chat-modal { animation: none !important; }
          .message-bubble { transition: none !important; }
        }
      `}</style>

      <div className="chat-shell relative mx-auto flex h-full max-w-[1600px] overflow-hidden bg-white shadow-none md:rounded-2xl md:shadow-[0_10px_60px_rgba(15,23,42,0.08)]">
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm md:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-[320px] flex-col border-r border-slate-100 bg-white transition-transform duration-300 md:static md:z-0 md:w-[330px] md:translate-x-0 lg:w-[360px] ${
            mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20">
                <MessageCircle size={23} />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  ChatApp
                </h1>
                <p className="text-xs text-slate-400">Messages &amp; people</p>
              </div>
            </div>

            <button
              onClick={() => setShowUserPicker(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition hover:bg-blue-600 hover:text-white"
              title="New conversation"
            >
              <Plus size={20} />
            </button>
          </div>

          <div className="px-4 pb-3 pt-5">
            <div className="relative">
              <Search
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full rounded-xl border border-slate-100 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-200 focus:bg-white focus:ring-4 focus:ring-blue-50"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-5 pb-2 pt-3">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">
              Conversations
            </p>
            <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">
              {rooms.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-3 pb-3">
            {initializing ? (
              <div className="flex flex-col items-center gap-3 py-12 text-slate-400">
                <LoaderCircle size={23} className="animate-spin text-blue-500" />
                <p className="text-sm">Loading conversations...</p>
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-12 text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 text-slate-300">
                  <MessageCircle size={25} />
                </div>
                <p className="text-sm font-semibold text-slate-600">
                  No conversations found
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Start a new conversation
                </p>
              </div>
            ) : (
              filteredRooms.map((room) => {
                const isDirect = room.type === "direct"
                const participantId = isDirect
                  ? room.participants.find((p) => p !== myId)
                  : null
                const participant = participantId
                  ? allUsers.find((u) => u.id === participantId)
                  : null
                const name = isDirect
                  ? participant?.username || "Direct Chat"
                  : room.name
                const isActive = room.id === activeRoomId

                return (
                  <button
                    key={room.id}
                    onClick={() => openChat(room.id)}
                    className={`chat-list-item group mb-1 flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-all ${
                      isActive ? "bg-blue-50 shadow-sm" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        className={`flex h-12 w-12 items-center justify-center rounded-full text-base font-semibold ${
                          isActive
                            ? "bg-blue-600 text-white"
                            : "bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600"
                        }`}
                      >
                        {name.charAt(0).toUpperCase()}
                      </div>
                      {isDirect && (
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isActive ? "text-blue-700" : "text-slate-800"
                        }`}
                      >
                        {name}
                      </p>
                      <p className="mt-1 truncate text-xs text-slate-400">
                        {isDirect
                          ? "Direct message"
                          : `${room.participants?.length || 0} members`}
                      </p>
                    </div>

                    <ChevronDown
                      size={15}
                      className={`rotate-[-90deg] transition ${
                        isActive
                          ? "text-blue-500"
                          : "text-slate-300 opacity-0 group-hover:opacity-100"
                      }`}
                    />
                  </button>
                )
              })
            )}
          </div>

          <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
            <div className="relative">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-bold text-white">
                {user?.username?.charAt(0).toUpperCase() || "U"}
              </div>
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800">
                {user?.username || "My account"}
              </p>
              <p className="text-xs text-emerald-600">Available</p>
            </div>
            <button
              onClick={signOut}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white hover:text-red-500"
              title="Sign out"
            >
              <LogOut size={17} />
            </button>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <div className="flex items-center justify-between rounded-xl px-2 py-2">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                {socketStatus === "connected" ? (
                  <Wifi size={15} className="text-emerald-500" />
                ) : (
                  <WifiOff size={15} className="text-amber-500" />
                )}
                {socketStatus === "connected"
                  ? "Connected"
                  : socketStatus === "connecting"
                    ? "Connecting..."
                    : "Offline"}
              </div>
              <span className="text-[11px] text-slate-300">ChatApp</span>
            </div>
          </div>
        </aside>

        {/* Main chat */}
        <main className="flex min-w-0 flex-1 flex-col bg-[#f8fafc] ">
          {!activeRoomId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="relative mb-6">
                <div className="flex h-24 w-24 items-center justify-center rounded-[30px] bg-blue-50 text-blue-500">
                  <MessageCircle size={43} strokeWidth={1.5} />
                </div>
                <div className="absolute -bottom-2 -right-2 flex h-10 w-10 items-center justify-center rounded-2xl border-4 border-[#f8fafc] bg-emerald-500 text-white">
                  <Check size={18} />
                </div>
              </div>
              <h2 className="text-xl font-bold text-slate-800">
                Welcome to ChatApp
              </h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
                Your conversations are all in one place. Select a chat or start
                a new conversation to get connected.
              </p>
              <button
                onClick={() => setShowUserPicker(true)}
                className="mt-6 flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 active:scale-95"
              >
                <Plus size={17} />
                Start a conversation
              </button>
            </div>
          ) : (
            <>
              {/* Header */}
              <header className="z-10 flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-4 py-3 md:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    onClick={() => setMobileSidebarOpen(true)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 md:hidden"
                  >
                    <Menu size={21} />
                  </button>

                  <button
                    onClick={() => setActiveRoomId(null)}
                    className="hidden h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 md:flex"
                    title="Back to conversations"
                  >
                    <ArrowLeft size={20} />
                  </button>

                  <div className="relative shrink-0">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-semibold text-white shadow-sm">
                      {activeChatName.charAt(0).toUpperCase()}
                    </div>
                    {activeRoom?.type === "direct" && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                    )}
                  </div>

                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold text-slate-800 md:text-base">
                        {activeChatName}
                      </h2>
                      <div className="mt-1 flex items-center gap-1.5">
                        {typingUsers.length > 0 ? (
                          <div className="flex items-center gap-1">
                            <div className="flex gap-1">
                              <span className="typing-dot" />
                              <span className="typing-dot" />
                              <span className="typing-dot" />
                            </div>
                            <p className="text-xs font-medium text-blue-600">
                              {typingUsers.length === 1
                                ? `${typingSenderName || "Someone"} is typing`
                                : `${typingUsers.length} people are typing`}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <p className="text-xs text-slate-400">
                              {socketStatus === "connected" ? "Online" : "Connecting..."}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      if (!notificationsEnabled) {
                        requestNotificationPermission().then(
                          setNotificationsEnabled
                        )
                      }
                    }}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                      notificationsEnabled
                        ? "bg-blue-50 text-blue-600"
                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    }`}
                    title={
                      notificationsEnabled
                        ? "Notifications enabled"
                        : "Enable notifications"
                    }
                  >
                    {notificationsEnabled ? (
                      <Bell size={19} />
                    ) : (
                      <BellOff size={19} />
                    )}
                  </button>
                  <button
                    className="hidden h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 sm:flex"
                    title="More options"
                  >
                    <MoreHorizontal size={20} />
                  </button>
                </div>
              </header>

              {keySyncMode !== "none" && (
                <form
                  onSubmit={handleKeySync}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 md:px-6"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">
                      {keySyncMode === "restore"
                        ? "Unlock multi-device encryption: "
                        : "Sync keys across devices: "}
                    </span>
                    <span>
                      {keySyncMode === "restore"
                        ? "Enter your account password to restore your decryption key on this device."
                        : "Enter your account password once so your mobile & laptop can share the same decryption key."}
                    </span>
                    {syncError && <span className="ml-2 font-semibold text-red-600">{syncError}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      required
                      value={syncPassword}
                      onChange={(e) => setSyncPassword(e.target.value)}
                      placeholder="Account password"
                      className="h-8 rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-blue-400"
                    />
                    <button
                      type="submit"
                      disabled={syncingKeys}
                      className="h-8 rounded-lg bg-amber-600 px-3 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
                    >
                      {syncingKeys ? "Syncing..." : keySyncMode === "restore" ? "Unlock" : "Sync Keys"}
                    </button>
                  </div>
                </form>
              )}

              {/* Messages — WhatsApp wallpaper feel */}
              <div
                className="flex-1 overflow-y-auto px-3 py-5 sm:px-6 md:px-8 scrollbar-thin"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 25% 25%, rgba(255,255,255,.5) 0, transparent 40%), radial-gradient(circle at 75% 75%, rgba(255,255,255,.4) 0, transparent 40%)",
                  backgroundColor: "#efeae2",
                }}
              >
				
                <div className="mx-auto flex max-w-6xl flex-col">
                  {messages.length === 0 && (
                    <div className="my-auto flex flex-col items-center justify-center py-20 text-center">
                      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-white text-blue-400 shadow-sm">
                        <MessageCircle size={29} />
                      </div>
                      <p className="font-semibold text-slate-700">
                        No messages yet
                      </p>
                      <p className="mt-1 text-sm text-slate-400">
                        Say hello and start the conversation!
                      </p>
                    </div>
                  )}

                  {groupedMessages.map(
                    ({ message: m, isFirstInGroup, isLastInGroup }) => {
                      const mine = m.sender_id === myId
                      const isDeleted =
                        m.content === "This message was deleted"

                      return (
                        <div
                          key={m.id}
                          className={`message-row group flex gap-2 ${
                            mine ? "justify-end" : "justify-start"
                          } ${
                            isLastInGroup ? "mb-4" : "mb-1"
                          }`}
                          onContextMenu={(e) => openContextMenu(e, m.id)}
                        >
                          {!mine && (
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center self-end rounded-full bg-blue-100 text-xs font-bold text-blue-600 ${
                                isLastInGroup ? "" : "opacity-0"
                              }`}
                            >
                              {(m.sender_name || "U")
                                .charAt(0)
                                .toUpperCase()}
                            </div>
                          )}

                          <div
                            className={`flex max-w-[85%] flex-col sm:max-w-[70%] ${
                              mine ? "items-end" : "items-start"
                            }`}
                          >
                            {!mine && isFirstInGroup && (
                              <p className="mb-1 ml-1 text-[11px] font-semibold text-slate-500">
                                {m.sender_name || "Someone"}
                              </p>
                            )}

                            <div
                              className={`message-bubble relative px-3 py-2 ${
                                mine
                                  ? "bg-indigo-100 text-slate-800"
                                  : "bg-white text-slate-800"
                              } ${
                                mine
                                  ? isFirstInGroup
                                    ? "rounded-lg rounded-tr-none bubble-mine-first"
                                    : "rounded-lg"
                                  : isFirstInGroup
                                    ? "rounded-lg rounded-tl-none bubble-other-first"
                                    : "rounded-lg"
                              } ${
                                isLastInGroup
                                  ? mine
                                    ? "rounded-br-none"
                                    : "rounded-bl-none"
                                  : ""
                              }`}
                            >
                              {/* Reply preview */}
                              {m.parent_message_id && (
                                <div
                                  className={`mb-1.5 rounded-md border-l-[3px] px-2 py-1.5 ${
                                    mine
                                      ? "border-emerald-500 bg-emerald-600/10"
                                      : "border-blue-500 bg-slate-50"
                                  }`}
                                >
                                  <p
                                    className={`text-[10px] font-semibold ${
                                      mine
                                        ? "text-emerald-700"
                                        : "text-blue-600"
                                    }`}
                                  >
                                    {m.parent_sender_name || "Message"}
                                  </p>
                                  <p className="mt-0.5 truncate text-xs text-slate-600">
                                    {m.parent_content || "Original message"}
                                  </p>
                                </div>
                              )}

                              <p
                                className={`whitespace-pre-wrap break-words pr-14 text-[13.5px] leading-[1.45] sm:text-sm ${
                                  isDeleted ? "italic opacity-60" : ""
                                }`}
                              >
                                {m.content}
                              </p>

                              {/* Timestamp + ticks pinned bottom-right */}
                              <div className="float-right -mt-4 ml-2 flex items-center gap-1">
                                <span className="text-[10px] text-slate-500">
                                  {new Date(m.created_at).toLocaleTimeString(
                                    [],
                                    { hour: "2-digit", minute: "2-digit" }
                                  )}
                                </span>
                                {mine && !isDeleted && (
                                  <CheckCheck
                                    size={14}
                                    className="text-blue-500"
                                  />
                                )}
                              </div>

                              {/* Action buttons — inline, visible on hover (always on touch) */}
                              {!isDeleted && !m.id.startsWith("temp-") && (
                                <div
                                  className="mt-1 flex items-center justify-end gap-1 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    onClick={() => replyToMessage(m)}
                                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-black/5 hover:text-blue-600"
                                    title="Reply"
                                  >
                                    <Reply size={12} />
                                    Reply
                                  </button>

                                  {mine && (
                                    <button
                                      onClick={() => deleteMessage(m.id)}
                                      disabled={deletingMessageId === m.id}
                                      className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-black/5 hover:text-red-500 disabled:opacity-50"
                                      title="Delete"
                                    >
                                      <Trash2 size={12} />
                                      Delete
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    }
                  )}

                  <div ref={bottomRef} />
                </div>
              </div>

              {/* Reply bar */}
              {replyTo && (
                <div className="mx-3 mb-1 flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 sm:mx-6">
                  <div className="h-9 w-1 rounded-full bg-blue-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-blue-600">
                      Replying to {replyTo.sender_name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {replyTo.content}
                    </p>
                  </div>
                  <button
                    onClick={() => setReplyTo(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-slate-700"
                  >
                    <X size={17} />
                  </button>
                </div>
              )}

              {/* Composer */}
              <div className="shrink-0 border-t border-slate-100 bg-[#f0f2f5] px-3 py-3 sm:px-6 sm:py-4">
                <form
                  onSubmit={handleSubmit}
                  className="mx-auto flex max-w-4xl items-center gap-2 sm:gap-3"
                >
                  <button
                    type="button"
                    className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white hover:text-blue-600 sm:flex"
                    title="Attachment"
                  >
                    <Paperclip size={20} />
                  </button>

                  <div className="relative flex-1">
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                      className="absolute left-3 top-1/2 flex -translate-y-1/2 items-center justify-center text-slate-400 transition hover:text-blue-600"
                    >
                      <Smile size={21} />
                    </button>

                    <input
                      value={messageInput}
                      onChange={(e) => {
                        setMessageInput(e.target.value)
                        handleTyping()
                      }}
                      autoComplete="off"
                      placeholder="Type a message"
                      className="h-12 w-full rounded-full border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!messageInput.trim()}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-emerald-600/20 transition hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:shadow-none"
                    title="Send"
                  >
                    <Send size={18} />
                  </button>
                </form>
              </div>
            </>
          )}
        </main>
      </div>

      {/* New chat modal */}
      {showUserPicker && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-3 backdrop-blur-sm sm:p-6">
          <div className="chat-modal flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-800">
                  New conversation
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Choose someone to start chatting
                </p>
              </div>
              <button
                onClick={() => setShowUserPicker(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-50 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4">
              <div className="relative">
                <Search
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search people..."
                  className="w-full rounded-xl border border-slate-100 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-blue-200 focus:bg-white focus:ring-4 focus:ring-blue-50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pb-3">
              {filteredUsers.length === 0 ? (
                <div className="py-10 text-center">
                  <Users size={28} className="mx-auto text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-slate-600">
                    No users found
                  </p>
                </div>
              ) : (
                filteredUsers.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => createDirectChat(u.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-blue-50"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-600">
                      {u.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {u.username}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Start a direct conversation
                      </p>
                    </div>
                    <MessageCircle size={17} className="text-blue-400" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Emoji picker */}
      {showEmojiPicker && activeRoomId && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowEmojiPicker(false)}
          />
          <div className="chat-modal fixed bottom-[85px] left-3 z-50 w-[min(350px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-2xl sm:bottom-[100px] sm:left-auto sm:right-8">
            <EmojiPicker
              onEmojiClick={handleEmojiClick}
              width="100%"
              height={350}
            />
          </div>
        </>
      )}

      {/* Message context menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[70] min-w-[170px] overflow-hidden rounded-xl border border-slate-100 bg-white p-1.5 shadow-xl"
        >
          <button
            onClick={() => {
              const msg = messages.find((m) => m.id === contextMenu.id)
              if (msg) replyToMessage(msg)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-600"
          >
            <Reply size={16} />
            Reply
          </button>

          {messages.find((m) => m.id === contextMenu.id)?.sender_id ===
            myId && (
            <button
              onClick={() => {
                deleteMessage(contextMenu.id)
                setContextMenu(null)
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-red-500 transition hover:bg-red-50"
            >
              <Trash2 size={16} />
              Delete message
            </button>
          )}
        </div>
      )}
    </div>
  )
}