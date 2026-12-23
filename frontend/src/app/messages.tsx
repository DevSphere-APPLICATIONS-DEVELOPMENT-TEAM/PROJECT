import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import BackButton from "../components/BackButton";
import { API_URL } from "../constants/api";

type Person = { _id: string; name: string; profilePicture?: string | null };
type ChatMessage = { _id: string; senderId: string | Person; text: string; createdAt: string };
type Conversation = { _id: string; participants: Person[]; rideId?: { pickup: string; destination: string; departureDate: string; departureTime: string } | null; messages: ChatMessage[]; updatedAt: string };

export default function MessagesScreen() {
  const router = useRouter();
  const { conversationId, userId, rideId } = useLocalSearchParams<{ conversationId?: string; userId?: string; rideId?: string }>();
  const [inbox, setInbox] = useState<Conversation[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [user, setUser] = useState<Person | null>(null);
  const [myId, setMyId] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const tokenHeader = useCallback(async () => {
    const token = await AsyncStorage.getItem("token");
    if (!token) throw new Error("Please log in again.");
    return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  }, []);

  const loadInbox = useCallback(async () => {
    try {
      const headers = await tokenHeader();
      const response = await fetch(`${API_URL}/messages`, { headers });
      const data = await response.json();
      if (response.ok) {
        if (data.currentUserId) setMyId(String(data.currentUserId));
        setInbox(data.conversations || []);
      }
    } finally { setLoading(false); }
  }, [tokenHeader]);

  const loadConversation = useCallback(async () => {
    try {
      const headers = await tokenHeader();
      const savedUser = await AsyncStorage.getItem("user");
      let currentUserId = myId;
      if (savedUser) {
        const parsedUser = JSON.parse(savedUser);
        currentUserId = String(parsedUser._id || parsedUser.id || "");
        setMyId(currentUserId);
      }
      let id = conversationId;
      if (!id && userId) {
        const createResponse = await fetch(`${API_URL}/messages/conversations`, { method: "POST", headers, body: JSON.stringify({ userId, rideId: rideId || null }) });
        const created = await createResponse.json();
        if (!createResponse.ok) throw new Error(created.message || "Unable to open conversation.");
        id = created.conversation._id;
      }
      if (!id) { await loadInbox(); return; }
      const response = await fetch(`${API_URL}/messages/${id}`, { headers });
      const data = await response.json();
      if (response.ok) {
        if (data.currentUserId) {
          currentUserId = String(data.currentUserId);
          setMyId(currentUserId);
        }
        setConversation(data.conversation);
        const participants = Array.isArray(data.conversation?.participants) ? data.conversation.participants : [];
        const requestedUserId = userId ? String(userId) : "";
        const otherUser = participants.find((participant: Person) => String(participant._id) !== String(currentUserId))
          || participants.find((participant: Person) => String(participant._id) === requestedUserId);
        setUser(otherUser || null);
      }
    } catch (error) {
      console.warn("Unable to load messages", error);
    } finally { setLoading(false); }
  }, [conversationId, userId, rideId, tokenHeader, loadInbox, myId]);

  useFocusEffect(useCallback(() => { if (conversationId || userId) loadConversation(); else loadInbox(); }, [conversationId, userId, loadConversation, loadInbox]));
  useEffect(() => {
    if (!conversationId && !userId) return;
    const timer = setInterval(loadConversation, 5000);
    return () => clearInterval(timer);
  }, [conversationId, userId, loadConversation]);

  const send = async () => {
    const body = text.trim();
    if (!body || !conversation) return;
    try {
      setSending(true);
      const headers = await tokenHeader();
      const response = await fetch(`${API_URL}/messages/${conversation._id}`, { method: "POST", headers, body: JSON.stringify({ text: body }) });
      const data = await response.json();
      if (response.ok) { setText(""); setConversation(data.conversation); }
    } finally { setSending(false); }
  };

  if (loading) return <View style={styles.loading}><ActivityIndicator color="#F28A24"/><Text style={styles.muted}>Loading messages…</Text></View>;

  if (!conversationId && !userId) return <View style={styles.screen}><View style={styles.top}><BackButton/><Text style={styles.title}>Messages</Text></View>{inbox.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No conversations yet</Text><Text style={styles.muted}>Open a driver or passenger profile to start a ride-related conversation.</Text></View> : <FlatList contentContainerStyle={styles.inboxContent} data={inbox} keyExtractor={(item) => item._id} renderItem={({ item }) => { const other = item.participants.find((p) => String(p._id) !== String(myId)) || item.participants[0]; const latest = item.messages[item.messages.length - 1]; return <TouchableOpacity style={styles.thread} onPress={() => router.push({ pathname: "/messages", params: { conversationId: item._id, ...(other?._id ? { userId: other._id } : {}) } })}><View style={styles.avatar}><Text style={styles.avatarText}>{other?.name?.slice(0,1) || "?"}</Text></View><View style={styles.threadBody}><View style={styles.line}><Text style={styles.person}>{other?.name || "Campus Ride user"}</Text><Text style={styles.time}>{latest ? new Date(latest.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</Text></View><Text style={styles.preview} numberOfLines={1}>{latest?.text || "Start a conversation"}</Text>{item.rideId && <Text style={styles.context}>{item.rideId.pickup} → {item.rideId.destination}</Text>}</View></TouchableOpacity>; }}/>}<NavBar active="messages"/></View>;

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}><View style={styles.top}><TouchableOpacity onPress={() => router.back()}><Text style={styles.backText}>‹</Text></TouchableOpacity><View style={styles.avatar}><Text style={styles.avatarText}>{user?.name?.slice(0,1) || "?"}</Text></View><View><Text style={styles.person}>{user?.name || "Ride conversation"}</Text><Text style={styles.muted}>Private ride conversation</Text></View></View>{conversation?.rideId && <View style={styles.rideContext}><Text style={styles.contextTitle}>Ride details</Text><Text style={styles.context}>{conversation.rideId.pickup} → {conversation.rideId.destination} · {conversation.rideId.departureDate} {conversation.rideId.departureTime}</Text></View>}<ScrollView style={styles.chat} contentContainerStyle={styles.chatContent}>{(conversation?.messages || []).map((message) => { const senderId = typeof message.senderId === "string" ? message.senderId : message.senderId?._id; const own = senderId === myId; return <View key={message._id} style={[styles.bubble, own ? styles.ownBubble : styles.otherBubble]}><Text style={own ? styles.ownText : styles.otherText}>{message.text}</Text><Text style={[styles.messageTime, own && styles.ownTime]}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text></View>; })}</ScrollView><View style={styles.composer}><TextInput value={text} onChangeText={setText} placeholder="Message about this ride…" style={styles.input} multiline/><TouchableOpacity style={styles.send} onPress={send} disabled={sending || !text.trim()}><Text style={styles.sendText}>{sending ? "…" : "➤"}</Text></TouchableOpacity></View><NavBar active="messages"/></KeyboardAvoidingView>;
}

const styles = StyleSheet.create({screen:{flex:1,backgroundColor:"#FFF9F2"},loading:{flex:1,justifyContent:"center",alignItems:"center",gap:10,backgroundColor:"#FFF9F2"},top:{flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:20,paddingTop:48,paddingBottom:15,backgroundColor:"#fff",borderBottomWidth:1,borderColor:"#eee5dc"},title:{fontSize:21,fontWeight:"bold",color:"#292929"},backText:{fontSize:30,color:"#a15b17"},avatar:{width:40,height:40,borderRadius:20,backgroundColor:"#fff0dd",alignItems:"center",justifyContent:"center"},avatarText:{fontWeight:"bold",color:"#965311"},person:{fontSize:13,fontWeight:"bold",color:"#333"},muted:{fontSize:10,color:"#888",marginTop:3},empty:{margin:20,padding:25,backgroundColor:"#fff",borderRadius:14,alignItems:"center",gap:8},emptyTitle:{fontSize:14,fontWeight:"bold",color:"#333"},inboxContent:{paddingBottom:94},thread:{flexDirection:"row",gap:11,padding:14,backgroundColor:"#fff",borderBottomWidth:1,borderColor:"#f1e9e0"},threadBody:{flex:1},line:{flexDirection:"row",justifyContent:"space-between"},time:{fontSize:9,color:"#999"},preview:{fontSize:11,color:"#777",marginTop:4},context:{fontSize:9,color:"#a15b17",marginTop:5},rideContext:{margin:12,padding:10,backgroundColor:"#fff0dd",borderRadius:9},contextTitle:{fontSize:10,fontWeight:"bold",color:"#7a4b1b",marginBottom:3},chat:{flex:1,minHeight:0},chatContent:{padding:14,paddingBottom:20,gap:10,justifyContent:"flex-end"},bubble:{maxWidth:"82%",padding:10,borderRadius:13},ownBubble:{alignSelf:"flex-end",backgroundColor:"#fff0dd",borderBottomRightRadius:4},otherBubble:{alignSelf:"flex-start",backgroundColor:"#fff",borderWidth:1,borderColor:"#eee5dc",borderBottomLeftRadius:4},ownText:{color:"#493622",fontSize:12},otherText:{color:"#333",fontSize:12},messageTime:{fontSize:8,color:"#999",textAlign:"right",marginTop:4},ownTime:{color:"#9b7953"},composer:{flexDirection:"row",alignItems:"flex-end",gap:8,padding:10,backgroundColor:"#fff",borderTopWidth:1,borderColor:"#eee5dc",marginBottom:84},input:{flex:1,maxHeight:90,borderRadius:18,borderWidth:1,borderColor:"#e8dfd7",paddingHorizontal:13,paddingVertical:9,fontSize:12,backgroundColor:"#fff"},send:{width:36,height:36,borderRadius:18,backgroundColor:"#F28A24",alignItems:"center",justifyContent:"center"},sendText:{color:"#fff",fontWeight:"bold"}});
