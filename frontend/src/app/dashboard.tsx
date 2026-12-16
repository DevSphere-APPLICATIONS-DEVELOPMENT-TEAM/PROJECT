import React, { useCallback, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Href, useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import { API_URL } from "../constants/api";

type RecentBooking = { _id: string; status: string; updatedAt?: string; rideId: { _id: string; pickup: string; destination: string; departureDate: string; departureTime: string; status: string } | null };

export default function HomeScreen() {
  const router = useRouter();
  const [recentTrips, setRecentTrips] = useState<RecentBooking[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);

  const loadRecentTrips = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem("token");
      if (!token) return;
      const response = await fetch(`${API_URL}/rides/my-bookings`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (response.ok) {
        const trips = (data.bookings || []).filter((item: RecentBooking) => item.rideId && item.rideId.status !== "cancelled");
        setRecentTrips(trips.slice(0, 3));
      }
    } catch (error) {
      console.log("Unable to load recent trips:", error);
    } finally { setLoadingRecent(false); }
  }, []);

  useFocusEffect(useCallback(() => { loadRecentTrips(); }, [loadRecentTrips]));

  const openWomenOnly = () => {
    router.push({ pathname: "/search-rides", params: { femaleOnly: "true" } } as Href);
  };

  const openRecent = (trip: RecentBooking) => {
    if (!trip.rideId) return;
    router.push({ pathname: "/search-rides", params: { pickup: trip.rideId.pickup, destination: trip.rideId.destination } } as Href);
  };

  return <View style={styles.screen}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
    <View style={styles.header}><View style={styles.brand}><Image source={require("../../assets/images/logoicon.png")} style={styles.logo} resizeMode="contain"/><View><Text style={styles.brandName}>Campus Ride</Text><Text style={styles.tagline}>Your campus, shared.</Text></View></View><View style={styles.avatar}><Text style={styles.avatarText}>UTM</Text></View></View>
    <Text style={styles.welcome}>Where do you want to go?</Text>
    <TouchableOpacity style={styles.searchCard} onPress={() => router.push("/search-rides" as Href)} accessibilityRole="button"><View><Text style={styles.searchLabel}>DESTINATION</Text><Text style={styles.searchPrompt}>⌖  Search a place or campus building</Text></View><View style={styles.searchArrow}><Text style={styles.arrowText}>›</Text></View></TouchableOpacity>
    <View style={styles.shortcutGrid}>
      <TouchableOpacity style={styles.shortcut} onPress={openWomenOnly} accessibilityRole="button"><View style={[styles.shortcutIcon, styles.womenIcon]}><Text style={styles.iconText}>♀</Text></View><Text style={styles.shortcutLabel}>Women-only</Text></TouchableOpacity>
      <TouchableOpacity style={styles.shortcut} onPress={() => router.push("/publish-ride" as Href)} accessibilityRole="button"><View style={styles.shortcutIcon}><Text style={styles.iconText}>＋</Text></View><Text style={styles.shortcutLabel}>Offer a Ride</Text></TouchableOpacity>
      <TouchableOpacity style={styles.shortcut} onPress={() => router.push("/ride-requests" as Href)} accessibilityRole="button"><View style={styles.shortcutIcon}><Text style={styles.iconText}>↗</Text></View><Text style={styles.shortcutLabel}>Ride Requests</Text></TouchableOpacity>
      <TouchableOpacity style={styles.shortcut} onPress={() => router.push("/messages" as Href)} accessibilityRole="button"><View style={styles.shortcutIcon}><Text style={styles.iconText}>✉</Text></View><Text style={styles.shortcutLabel}>Messages</Text></TouchableOpacity>
    </View>
    <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Recent trips</Text><Text style={styles.sectionSubtitle}>Repeat a route you’ve booked before</Text></View><TouchableOpacity onPress={() => router.push("/activity" as Href)}><Text style={styles.seeAll}>Activity ›</Text></TouchableOpacity></View>
    {loadingRecent ? <View style={styles.empty}><ActivityIndicator color="#F28A24"/></View> : recentTrips.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>Your recent routes will appear here</Text><Text style={styles.emptyText}>Book a ride and you can search the same route again from Home.</Text><TouchableOpacity style={styles.findButton} onPress={() => router.push("/search-rides" as Href)}><Text style={styles.findButtonText}>Find a Ride</Text></TouchableOpacity></View> : recentTrips.map((trip) => <TouchableOpacity key={trip._id} style={styles.tripCard} onPress={() => openRecent(trip)}><View style={styles.tripRoute}><Text style={styles.tripDot}>●</Text><Text style={styles.tripRouteText} numberOfLines={1}>{trip.rideId?.pickup}</Text><Text style={styles.tripArrow}>→</Text><Text style={styles.tripRouteText} numberOfLines={1}>{trip.rideId?.destination}</Text></View><View style={styles.tripBottom}><Text style={styles.tripDate}>{trip.rideId?.departureDate} · {trip.rideId?.departureTime}</Text><Text style={styles.repeat}>Search again ›</Text></View></TouchableOpacity>)}
  </ScrollView><NavBar active="home"/></View>;
}

const styles = StyleSheet.create({screen:{flex:1,backgroundColor:"#FFF9F2"},content:{paddingHorizontal:20,paddingTop:48,paddingBottom:25},header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:25},brand:{flexDirection:"row",alignItems:"center",gap:10},logo:{width:45,height:45,borderRadius:12},brandName:{fontSize:19,fontWeight:"900",color:"#F28A24"},tagline:{fontSize:10,color:"#7d756d",marginTop:1},avatar:{width:34,height:34,borderRadius:17,backgroundColor:"#fff0dd",alignItems:"center",justifyContent:"center"},avatarText:{fontSize:9,color:"#a15b17",fontWeight:"bold"},welcome:{fontSize:23,fontWeight:"bold",color:"#292929",marginBottom:13},searchCard:{backgroundColor:"#fff",borderWidth:1,borderColor:"#eee2d6",borderRadius:15,padding:15,flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:18},searchLabel:{fontSize:9,fontWeight:"bold",letterSpacing:1,color:"#9a8e82",marginBottom:6},searchPrompt:{fontSize:13,color:"#777"},searchArrow:{width:31,height:31,borderRadius:10,backgroundColor:"#F28A24",alignItems:"center",justifyContent:"center"},arrowText:{fontSize:22,lineHeight:24,color:"#fff"},shortcutGrid:{flexDirection:"row",gap:10,marginBottom:27},shortcut:{flex:1,minHeight:91,backgroundColor:"#fff",borderColor:"#eee5dc",borderWidth:1,borderRadius:14,alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:3},shortcutIcon:{height:38,width:38,borderRadius:13,backgroundColor:"#fff1df",alignItems:"center",justifyContent:"center"},womenIcon:{backgroundColor:"#fff0f4"},iconText:{fontSize:21,color:"#a65e15",fontWeight:"bold"},shortcutLabel:{fontSize:10,fontWeight:"bold",color:"#413b36",textAlign:"center"},sectionHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:11},sectionTitle:{fontSize:17,fontWeight:"bold",color:"#292929"},sectionSubtitle:{fontSize:10,color:"#888",marginTop:3},seeAll:{fontSize:10,color:"#a15b17",fontWeight:"bold"},empty:{backgroundColor:"#fff",borderWidth:1,borderColor:"#eee5dc",borderRadius:14,padding:19,alignItems:"center"},emptyTitle:{fontSize:12,fontWeight:"bold",color:"#39332d",textAlign:"center"},emptyText:{fontSize:10,color:"#888",textAlign:"center",marginTop:5,lineHeight:15},findButton:{backgroundColor:"#F28A24",borderRadius:9,paddingVertical:9,paddingHorizontal:18,marginTop:13},findButtonText:{fontSize:11,color:"#fff",fontWeight:"bold"},tripCard:{backgroundColor:"#fff",borderWidth:1,borderColor:"#eee5dc",borderRadius:13,padding:14,marginBottom:9},tripRoute:{flexDirection:"row",alignItems:"center",gap:7},tripDot:{fontSize:9,color:"#F28A24"},tripRouteText:{flexShrink:1,fontSize:11,fontWeight:"bold",color:"#333"},tripArrow:{fontSize:11,color:"#F28A24"},tripBottom:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:9,paddingTop:8,borderTopWidth:1,borderTopColor:"#f3eee8"},tripDate:{fontSize:9,color:"#888"},repeat:{fontSize:10,color:"#a15b17",fontWeight:"bold"}});
