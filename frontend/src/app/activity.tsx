import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NavBar from "../components/NavBar";
import TripSafetyActions from "../components/TripSafetyActions";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { API_URL } from "../constants/api";
import {
  displayDepartureDate,
  displayDepartureTime,
} from "../utils/departureSchedule";

type BookedRide = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  cost: number;
  status: string;
  tripStatus?: string;
  driverId?: { _id?: string; name?: string } | null;
};

type Booking = {
  _id: string;
  status: string;
  seatId?: string | null;
  currentFare?: number;
  payment_method?: "CASH" | "ONLINE" | null;
  payment_status?: "UNPAID" | "AWAITING_CONFIRMATION" | "PAID" | "REJECTED";
  payment_proof_url?: string | null;
  driverQrUrl?: string;
  holdExpiresAt?: string | null;
  lastOfferBy?: "driver" | "passenger";
  rideId: BookedRide | null;
};
type IncomingBooking = { _id: string; status: string; seatId?: string; boardedAt?: string | null; holdExpiresAt?: string | null; currentFare?: number; lastOfferBy?: "driver" | "passenger"; payment_method?: "CASH" | "ONLINE" | null; payment_status?: "UNPAID" | "AWAITING_CONFIRMATION" | "PAID" | "REJECTED"; payment_proof_url?: string | null; passengerId?: { _id: string; name?: string }; rideId?: { _id: string; pickup: string; destination: string; departureDate: string; departureTime: string; cost: number } };

type PublishedRide = {
  _id: string;
  pickup: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  departureAt?: string | null;
  cost: number;
  seats: number;
  status: string;
  tripStatus?: string;
};

export default function ActivityScreen() {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [publishedRides, setPublishedRides] = useState<PublishedRide[]>([]);
  const [incomingBookings, setIncomingBookings] = useState<IncomingBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingRideId, setCancellingRideId] = useState<string | null>(null);
  const [paymentActionId, setPaymentActionId] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState("");
  const [paymentErrorBookingId, setPaymentErrorBookingId] = useState<string | null>(null);
  const [receiptDrafts, setReceiptDrafts] = useState<Record<string, string>>({});
  const [counterDrafts, setCounterDrafts] = useState<Record<string, string>>({});

  const updateBoarding = async (bookingId: string, action: "boarded" | "no_show") => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/bookings/${bookingId}/boarding`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update boarding status.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to update boarding status.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const respondToOffer = async (bookingId: string, action: "accept" | "decline" | "counter") => {
    try {
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/respond`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ action, fare: counterDrafts[bookingId] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to respond to offer.");
      setPaymentError("");
      setCounterDrafts((drafts) => ({ ...drafts, [bookingId]: "" }));
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to respond to offer.");
      setPaymentErrorBookingId(bookingId);
    }
  };

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again to view your bookings.");

      const headers = { Authorization: `Bearer ${token}` };
      const [bookingResponse, ridesResponse, incomingResponse] = await Promise.all([
        fetch(`${API_URL}/rides/my-bookings`, { headers }),
        fetch(`${API_URL}/rides/my-rides`, { headers }),
        fetch(`${API_URL}/rides/incoming-bookings`, { headers }),
      ]);
      const [bookingData, ridesData, incomingData] = await Promise.all([
        bookingResponse.json(),
        ridesResponse.json(),
        incomingResponse.json().catch(() => ({})),
      ]);
      if (!bookingResponse.ok) {
        throw new Error(bookingData.message || "Unable to load booked rides.");
      }
      if (!ridesResponse.ok) {
        throw new Error(ridesData.message || "Unable to load published rides.");
      }
      setBookings(bookingData.bookings || []);
      setPublishedRides(ridesData.rides || []);
      setIncomingBookings(incomingResponse.ok ? incomingData.bookings || [] : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your rides.");
    } finally {
      setLoading(false);
    }
  }, []);

  const respondToRequest = async (bookingId: string, action: "accept" | "decline") => {
    const token = await AsyncStorage.getItem("token");
    const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/respond`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await response.json();
    if (!response.ok) {
      if (Platform.OS === "web") window.alert(data.message || "Unable to update request.");
      else Alert.alert("Booking request", data.message || "Unable to update request.");
      return;
    }
    await loadBookings();
  };

  const choosePayment = async (bookingId: string, method: "CASH" | "ONLINE") => {
    try {
      setPaymentActionId(bookingId);
      setPaymentError("");
      setPaymentErrorBookingId(null);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/bookings/${bookingId}/payment-method`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ payment_method: method }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to start payment.");
      setBookings((items) => items.map((item) => item._id === bookingId ? { ...item, ...data.booking, driverQrUrl: data.driver_qr_url || item.driverQrUrl } : item));
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to start payment.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const chooseReceipt = async (bookingId: string) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error("Allow photo access to select your payment receipt.");
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 0.8 });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const processed = await ImageManipulator.manipulateAsync(result.assets[0].uri, [{ resize: { width: 900 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      if (!processed.base64) throw new Error("Could not read the selected receipt image.");
      setReceiptDrafts((items) => ({ ...items, [bookingId]: `data:image/jpeg;base64,${processed.base64}` }));
      setPaymentError("");
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to select the receipt image.");
      setPaymentErrorBookingId(bookingId);
    }
  };

  const submitReceipt = async (bookingId: string) => {
    const proof = receiptDrafts[bookingId];
    if (!proof) {
      setPaymentError("Upload a receipt screenshot first.");
      setPaymentErrorBookingId(bookingId);
      return;
    }
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/bookings/${bookingId}/submit-payment`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ payment_proof_url: proof }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit payment proof.");
      setReceiptDrafts((items) => { const next = { ...items }; delete next[bookingId]; return next; });
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to submit payment proof.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const verifyPayment = async (bookingId: string, decision: "confirm" | "reject") => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/bookings/${bookingId}/verify-payment`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update payment status.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to update payment status.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadBookings();
    }, [loadBookings])
  );

  const cancelBooking = async (rideId: string) => {
    try {
      setCancellingRideId(rideId);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");

      const response = await fetch(`${API_URL}/rides/${rideId}/book`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to cancel this booking.");
      }
      setBookings((current) =>
        current.filter((booking) => booking.rideId?._id !== rideId)
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to cancel this booking.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Cancellation failed", message);
    } finally {
      setCancellingRideId(null);
    }
  };

  const confirmCancel = (rideId: string) => {
    if (Platform.OS === "web") {
      if (window.confirm("Cancel your booking for this ride?")) {
        cancelBooking(rideId);
      }
      return;
    }

    Alert.alert("Cancel booking?", "This will release your seat for another passenger.", [
      { text: "Keep booking", style: "cancel" },
      { text: "Cancel booking", style: "destructive", onPress: () => cancelBooking(rideId) },
    ]);
  };

  const cancelPublishedRide = async (rideId: string) => {
    try {
      setCancellingRideId(rideId);
      const token = await AsyncStorage.getItem("token");
      if (!token) throw new Error("Please log in again.");
      const response = await fetch(`${API_URL}/rides/${rideId}/cancel`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to cancel this ride.");
      await loadBookings();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to cancel this ride.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Cancellation failed", message);
    } finally {
      setCancellingRideId(null);
    }
  };

  const confirmCancelPublishedRide = (rideId: string) => {
    const message = "Passengers with an active booking will see a cancellation update in their Activity.";
    if (Platform.OS === "web") {
      if (window.confirm(`Cancel this published ride?\n\n${message}`)) {
        cancelPublishedRide(rideId);
      }
      return;
    }
    Alert.alert("Cancel published ride?", message, [
      { text: "Keep ride", style: "cancel" },
      { text: "Cancel ride", style: "destructive", onPress: () => cancelPublishedRide(rideId) },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.subtitle}>Manage your booked and published rides</Text>
        </View>

        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator size="large" color="#F28A24" />
            <Text style={styles.stateText}>Loading your bookings...</Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>Unable to load bookings</Text>
            <Text style={styles.stateText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={loadBookings}>
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Booked rides</Text>
              <Text style={styles.sectionCaption}>Rides you booked as a passenger</Text>
            </View>
            {bookings.length === 0 ? (
              <View style={styles.emptySection}>
                <Text style={styles.stateText}>No booked rides yet.</Text>
                <TouchableOpacity style={styles.inlineLink} onPress={() => router.push("/search-rides" as any)}>
                  <Text style={styles.inlineLinkText}>Find a ride</Text>
                </TouchableOpacity>
              </View>
            ) : bookings.map((booking) => {
              const ride = booking.rideId;
              if (!ride) return null;
              const cancelledByDriver = booking.status === "cancelled_by_driver" || ride.status === "cancelled";
              const isActive = !cancelledByDriver && ride.status === "approved" && ["requested", "countered", "APPROVED", "approved_pending_payment", "payment_failed", "CONFIRMED", "booked", "in_progress"].includes(booking.status);
              return (
                <View key={booking._id} style={styles.bookingCard}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>Passenger booking</Text>
                    <Text style={[styles.bookedBadge, cancelledByDriver && styles.cancelledBadge]}>
                      {cancelledByDriver ? "Cancelled by driver" : booking.status === "requested" ? "Awaiting driver" : booking.status === "countered" ? "Fare offer pending" : ["APPROVED", "approved_pending_payment"].includes(booking.status) ? "Seat held · payment needed" : booking.status === "expired" ? "Hold expired" : booking.status === "payment_failed" ? "Payment failed · retry or choose cash" : booking.status === "rejected" ? "Request declined" : booking.status === "no_show" ? "No-show" : booking.status === "in_progress" ? "Trip in progress" : booking.status === "completed" || ride.status === "completed" ? "Trip completed" : "Confirmed"}
                    </Text>
                  </View>
                  <Text style={styles.route}>{ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}</Text>
                  <Text style={styles.detail}>{displayDepartureDate(ride)} · {displayDepartureTime(ride)}</Text>
                  <View style={styles.infoRow}>
                    <TouchableOpacity onPress={() => ride.driverId?._id && router.push({ pathname: "/user-profile", params: { userId: ride.driverId._id, rideId: ride._id } })}>
                      <Text style={[styles.detail, styles.profileLink]}>Driver: {ride.driverId?.name || "Campus Ride Driver"} · View profile</Text>
                    </TouchableOpacity>
                    <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)}</Text>
                  </View>
                  {cancelledByDriver && <Text style={styles.cancelNotice}>The driver cancelled this ride. Your booking is no longer active.</Text>}
                  {booking.status === "requested" && <Text style={styles.workflowHint}>Your {booking.seatId ? booking.seatId.replaceAll("_", " ") : "seat"} request is waiting for driver approval.</Text>}
                  {booking.status === "countered" && <Text style={styles.workflowHint}>Current fare offer: RM {Number(booking.currentFare || ride.cost).toFixed(2)}. Reply to the driver in Messages to continue negotiation.</Text>}
                  {booking.status === "countered" && booking.lastOfferBy === "driver" && <View style={styles.offerControls}><TextInput value={counterDrafts[booking._id] || ""} onChangeText={(value) => setCounterDrafts((drafts) => ({ ...drafts, [booking._id]: value }))} placeholder="Your counter fare (RM)" keyboardType="decimal-pad" style={styles.offerInput} /><TouchableOpacity style={styles.detailsButton} onPress={() => respondToOffer(booking._id, "accept")}><Text style={styles.detailsText}>Accept RM {Number(booking.currentFare || ride.cost).toFixed(2)}</Text></TouchableOpacity><TouchableOpacity style={styles.cancelButton} onPress={() => respondToOffer(booking._id, "decline")}><Text style={styles.cancelText}>Reject offer</Text></TouchableOpacity><TouchableOpacity style={styles.detailsButton} onPress={() => respondToOffer(booking._id, "counter")}><Text style={styles.detailsText}>Counter</Text></TouchableOpacity></View>}
                  {paymentError && paymentErrorBookingId === booking._id && <Text style={styles.paymentError}>{paymentError}</Text>}
                  {["APPROVED", "approved_pending_payment", "payment_failed"].includes(booking.status) && <View style={styles.paymentPanel}>
                    <Text style={styles.paymentTitle}>Driver approved your seat · agreed fare RM {Number(booking.currentFare || ride.cost).toFixed(2)}</Text>
                    {booking.holdExpiresAt && <Text style={styles.workflowHint}>Seat held until {new Date(booking.holdExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.</Text>}
                    {booking.payment_status === "AWAITING_CONFIRMATION" && <Text style={styles.workflowHint}>Awaiting Driver Confirmation. The driver is checking your payment proof.</Text>}
                    {booking.payment_status === "REJECTED" && <Text style={styles.paymentError}>Payment was not received. You can retry with QR or switch to cash.</Text>}
                    {paymentError && paymentErrorBookingId === booking._id && <Text style={styles.paymentError}>{paymentError}</Text>}
                    {booking.payment_method === "ONLINE" && booking.payment_status !== "AWAITING_CONFIRMATION" && booking.driverQrUrl && <Image source={{ uri: booking.driverQrUrl }} style={styles.qrImage} resizeMode="contain" />}
                    {booking.payment_method === "ONLINE" && booking.payment_status !== "AWAITING_CONFIRMATION" && <>
                      {receiptDrafts[booking._id] ? <Image source={{ uri: receiptDrafts[booking._id] }} style={styles.receiptPreview} resizeMode="contain" /> : null}
                      <View style={styles.actions}>
                        <TouchableOpacity disabled={paymentActionId === booking._id} style={styles.detailsButton} onPress={() => chooseReceipt(booking._id)}><Text style={styles.detailsText}>{receiptDrafts[booking._id] ? "Replace receipt screenshot" : "Upload receipt screenshot"}</Text></TouchableOpacity>
                        <TouchableOpacity disabled={paymentActionId === booking._id || !receiptDrafts[booking._id]} style={[styles.detailsButton, !receiptDrafts[booking._id] && styles.disabledButton]} onPress={() => submitReceipt(booking._id)}><Text style={styles.detailsText}>{paymentActionId === booking._id ? "Sending…" : "I Have Paid"}</Text></TouchableOpacity>
                      </View>
                    </>}
                    {booking.payment_status !== "AWAITING_CONFIRMATION" && <View style={styles.actions}>
                      {(booking.payment_method !== "CASH" || booking.payment_status === "REJECTED") && <TouchableOpacity disabled={paymentActionId === booking._id} style={styles.detailsButton} onPress={() => choosePayment(booking._id, "CASH")}><Text style={styles.detailsText}>Choose Cash</Text></TouchableOpacity>}
                      {(booking.payment_method !== "ONLINE" || booking.payment_status === "REJECTED") && <TouchableOpacity disabled={paymentActionId === booking._id} style={styles.detailsButton} onPress={() => choosePayment(booking._id, "ONLINE")}><Text style={styles.detailsText}>Pay by DuitNow QR</Text></TouchableOpacity>}
                    </View>}
                  </View>}
                  {booking.status === "CONFIRMED" && <Text style={styles.workflowHint}>Booking confirmed · {booking.payment_method === "CASH" ? "cash payment" : "DuitNow payment received"}</Text>}
                  {(booking.status === "requested" || booking.status === "countered") && !!ride.driverId?._id && <TouchableOpacity style={styles.inlineLink} onPress={() => router.push({ pathname: "/messages", params: { userId: ride.driverId!._id, rideId: ride._id } } as any)}><Text style={styles.inlineLinkText}>Message driver / negotiate fare</Text></TouchableOpacity>}
                  {isActive && booking.status !== "rejected" && <View style={styles.actions}>
                    <TouchableOpacity style={styles.detailsButton} onPress={() => router.push({ pathname: "/ride-details", params: { rideId: ride._id } })}>
                      <Text style={styles.detailsText}>Ride Details</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.cancelButton} disabled={cancellingRideId !== null} onPress={() => confirmCancel(ride._id)}>
                      {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Booking</Text>}
                    </TouchableOpacity>
                  </View>}
                  {isActive && ride.tripStatus === "en_route" && <TripSafetyActions driverName={ride.driverId?.name} pickup={ride.pickup} destination={ride.destination} departureDate={displayDepartureDate(ride)} departureTime={displayDepartureTime(ride)} costPerPerson={booking.currentFare || ride.cost} />}
                  {(booking.status === "in_progress" || (booking.status === "CONFIRMED" && ride.tripStatus === "en_route")) && <TouchableOpacity style={styles.detailsButton} onPress={() => router.push({ pathname: "/active-trip", params: { rideId: ride._id, bookingId: booking._id, pickup: ride.pickup, destination: ride.destination } } as any)}><Text style={styles.detailsText}>Live trip · GPS</Text></TouchableOpacity>}
                  {cancelledByDriver && <TouchableOpacity style={styles.detailsButton} onPress={() => router.push("/search-rides" as any)}><Text style={styles.detailsText}>Find another ride</Text></TouchableOpacity>}
                  {["rejected", "expired"].includes(booking.status) && <TouchableOpacity style={styles.detailsButton} onPress={() => router.push("/search-rides" as any)}><Text style={styles.detailsText}>Find another ride</Text></TouchableOpacity>}
                </View>
              );
            })}

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Passenger requests & bookings</Text>
              <Text style={styles.sectionCaption}>Review requests and see confirmed passenger details</Text>
            </View>
            {incomingBookings.length === 0 ? <View style={styles.emptySection}><Text style={styles.stateText}>No passenger requests or bookings yet.</Text></View> : incomingBookings.map((request) => (
              <View key={request._id} style={styles.bookingCard}>
                <Text style={styles.cardTitle}>{request.passengerId?.name || "Passenger"} · {request.seatId?.replaceAll("_", " ") || "Seat requested"} · {request.status === "CONFIRMED" || request.status === "booked" ? request.boardedAt ? "Boarded" : "Confirmed" : request.status === "approved_pending_payment" ? "Seat held · awaiting payment" : request.status === "in_progress" ? "On trip" : request.status === "completed" ? "Trip complete" : request.status === "no_show" ? "No-show" : "Pending"}</Text>
                <Text style={styles.route}>{request.rideId?.pickup || "Pickup"} → {request.rideId?.destination || "Destination"}</Text>
                <Text style={styles.detail}>{request.rideId?.departureDate} · {request.rideId?.departureTime} · RM {Number(request.currentFare || request.rideId?.cost || 0).toFixed(2)}</Text>
                {request.status === "requested" && <View style={styles.actions}><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(request._id, "accept")}><Text style={styles.detailsText}>Approve · hold 15 min</Text></TouchableOpacity><TouchableOpacity style={styles.cancelButton} onPress={() => respondToRequest(request._id, "decline")}><Text style={styles.cancelText}>Reject</Text></TouchableOpacity></View>}
                {(request.status === "requested" || (request.status === "countered" && request.lastOfferBy === "passenger")) && <View style={styles.offerControls}><TextInput value={counterDrafts[request._id] || ""} onChangeText={(value) => setCounterDrafts((drafts) => ({ ...drafts, [request._id]: value }))} placeholder="Counter fare (RM)" keyboardType="decimal-pad" style={styles.offerInput} /><TouchableOpacity style={styles.detailsButton} onPress={() => respondToOffer(request._id, "counter")}><Text style={styles.detailsText}>Counter</Text></TouchableOpacity>{request.status === "countered" && <TouchableOpacity style={styles.detailsButton} onPress={() => respondToOffer(request._id, "accept")}><Text style={styles.detailsText}>Accept offer</Text></TouchableOpacity>}</View>}
                {request.status === "CONFIRMED" && !request.boardedAt && <View style={styles.actions}><TouchableOpacity disabled={paymentActionId === request._id} style={styles.detailsButton} onPress={() => updateBoarding(request._id, "boarded")}><Text style={styles.detailsText}>Mark boarded</Text></TouchableOpacity><TouchableOpacity disabled={paymentActionId === request._id} style={styles.cancelButton} onPress={() => updateBoarding(request._id, "no_show")}><Text style={styles.cancelText}>Mark no-show</Text></TouchableOpacity></View>}
                {request.status === "in_progress" && <TouchableOpacity style={styles.detailsButton} onPress={() => request.rideId && router.push({ pathname: "/active-trip", params: { rideId: request.rideId._id, bookingId: request._id, pickup: request.rideId.pickup, destination: request.rideId.destination } } as any)}><Text style={styles.detailsText}>Live trip · GPS</Text></TouchableOpacity>}
                {request.status === "approved_pending_payment" && request.holdExpiresAt && <Text style={styles.workflowHint}>Seat hold expires at {new Date(request.holdExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.</Text>}
                {request.status === "countered" && <Text style={styles.workflowHint}>Passenger sent a fare counteroffer. Continue negotiation in Messages.</Text>}
                {request.payment_status === "AWAITING_CONFIRMATION" && request.payment_proof_url && <><Text style={styles.workflowHint}>Online payment proof submitted. Verify the transfer against your DuitNow account.</Text><Image source={{ uri: request.payment_proof_url }} style={styles.receiptPreview} resizeMode="contain" /><View style={styles.actions}><TouchableOpacity disabled={paymentActionId === request._id} style={styles.detailsButton} onPress={() => verifyPayment(request._id, "confirm")}><Text style={styles.detailsText}>Confirm Received</Text></TouchableOpacity><TouchableOpacity disabled={paymentActionId === request._id} style={styles.cancelButton} onPress={() => verifyPayment(request._id, "reject")}><Text style={styles.cancelText}>Not Received</Text></TouchableOpacity></View></>}
                {paymentError && paymentErrorBookingId === request._id && <Text style={styles.paymentError}>{paymentError}</Text>}
                {!!request.passengerId?._id && <TouchableOpacity style={styles.inlineLink} onPress={() => router.push({ pathname: "/messages", params: { userId: request.passengerId!._id } } as any)}><Text style={styles.inlineLinkText}>Message passenger / negotiate fare</Text></TouchableOpacity>}
              </View>
            ))}

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Published rides</Text>
              <Text style={styles.sectionCaption}>Rides you published as a driver</Text>
            </View>
            {publishedRides.length === 0 ? (
              <View style={styles.emptySection}><Text style={styles.stateText}>You haven’t published any rides.</Text></View>
            ) : publishedRides.map((ride) => (
              <View key={ride._id} style={styles.bookingCard}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>Published ride</Text>
                  <Text style={[styles.bookedBadge, ride.status === "cancelled" && styles.cancelledBadge]}>
                    {ride.status === "cancelled" ? "Cancelled" : ride.status === "completed" ? "Completed" : ride.tripStatus === "en_route" ? "En route" : ride.tripStatus === "arrived" ? "Arrived" : "Upcoming"}
                  </Text>
                </View>
                <Text style={styles.route}>{ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}</Text>
                <Text style={styles.detail}>{displayDepartureDate(ride)} · {displayDepartureTime(ride)}</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.detail}>{ride.seats} seats available</Text>
                  <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)} / person</Text>
                </View>
                {ride.status === "approved" && <TouchableOpacity style={[styles.cancelButton, styles.cancelPublishedButton]} disabled={cancellingRideId !== null} onPress={() => confirmCancelPublishedRide(ride._id)}>
                  {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Published Ride</Text>}
                </TouchableOpacity>}
                {ride.status === "approved" && ride.tripStatus === "en_route" && <TripSafetyActions pickup={ride.pickup} destination={ride.destination} departureDate={displayDepartureDate(ride)} departureTime={displayDepartureTime(ride)} costPerPerson={ride.cost} />}
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <NavBar active="activity" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFF9F2" },
  content: { paddingHorizontal: 20, paddingTop: 50, paddingBottom: 105, flexGrow: 1 },
  header: { marginBottom: 20 },
  sectionHeading: { marginTop: 20, marginBottom: 9 },
  sectionTitle: { fontSize: 17, fontWeight: "bold", color: "#292929" },
  sectionCaption: { fontSize: 11, color: "#888", marginTop: 3 },
  profileLink: { color: "#A15B17", textDecorationLine: "underline" },
  emptySection: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#F1E7DB" },
  inlineLink: { alignSelf: "flex-start", marginTop: 7 },
  inlineLinkText: { color: "#B45E14", fontSize: 12, fontWeight: "bold" },
  title: { fontSize: 25, fontWeight: "bold", color: "#292929" },
  subtitle: { fontSize: 13, color: "#888", marginTop: 4 },
  stateCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#F1E7DB",
    padding: 24,
    alignItems: "center",
    marginTop: 20,
  },
  stateText: { color: "#888", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 9 },
  emptyIcon: { color: "#F28A24", fontSize: 34, marginBottom: 8 },
  emptyTitle: { color: "#333", fontSize: 15, fontWeight: "bold", textAlign: "center" },
  retryButton: { backgroundColor: "#F28A24", borderRadius: 9, paddingHorizontal: 20, paddingVertical: 10, marginTop: 15 },
  retryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  bookingCard: { backgroundColor: "#FFFFFF", borderRadius: 15, borderWidth: 1, borderColor: "#F1E7DB", padding: 16, marginBottom: 14 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  cardTitle: { fontSize: 13, fontWeight: "bold", color: "#333" },
  bookedBadge: { color: "#287D3C", backgroundColor: "#E8F7E9", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, fontSize: 10, fontWeight: "bold" },
  cancelledBadge: { color: "#A8322A", backgroundColor: "#FFF0EE" },
  cancelNotice: { marginTop: 12, padding: 10, borderRadius: 9, backgroundColor: "#FFF4F2", color: "#923B34", fontSize: 11, lineHeight: 16 },
  route: { fontSize: 15, fontWeight: "bold", color: "#333" },
  arrow: { color: "#F28A24" },
  detail: { fontSize: 11, color: "#888", marginTop: 7 },
  workflowHint: { marginTop: 10, color: "#7A6250", fontSize: 11, lineHeight: 16 },
  paymentPanel: { marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#F1E2D3", backgroundColor: "#FFF8F0" },
  paymentTitle: { color: "#514234", fontSize: 12, fontWeight: "700" },
  paymentError: { marginTop: 8, color: "#A8322A", fontSize: 11, lineHeight: 16 },
  qrImage: { width: 220, height: 220, maxWidth: "100%", alignSelf: "center", marginTop: 12, backgroundColor: "#FFFFFF", borderRadius: 10 },
  receiptPreview: { width: "100%", height: 220, marginTop: 10, backgroundColor: "#FFFFFF", borderRadius: 10 },
  disabledButton: { opacity: 0.5 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 5 },
  cost: { fontSize: 13, fontWeight: "bold", color: "#F28A24" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 15 },
  offerControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 },
  offerInput: { minWidth: 135, flexGrow: 1, height: 40, borderWidth: 1, borderColor: "#E9DED3", borderRadius: 9, paddingHorizontal: 10, backgroundColor: "#FFFFFF", color: "#333", fontSize: 12 },
  detailsButton: { flex: 1, minWidth: 128, minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#F28A24", borderRadius: 9, paddingVertical: 10, alignItems: "center" },
  detailsText: { color: "#B45E14", fontSize: 11, fontWeight: "bold" },
  cancelButton: { flex: 1, minWidth: 128, minHeight: 44, borderWidth: 1, borderColor: "#F4B4AE", backgroundColor: "#FFF5F4", borderRadius: 9, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  cancelText: { color: "#B42318", fontSize: 11, fontWeight: "bold" },
  cancelPublishedButton: { marginTop: 13, paddingVertical: 11, alignItems: "center", justifyContent: "center" },
});
