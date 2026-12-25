import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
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
import PushNotificationButton from "../components/PushNotificationButton";
import ReportIssue from "../components/ReportIssue";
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
  liveLocation?: { latitude: number; longitude: number; updatedAt?: string | null };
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
  review?: { rating?: number | null; comment?: string; submittedAt?: string | null };
  driverQrUrl?: string;
  holdExpiresAt?: string | null;
  lastOfferBy?: "driver" | "passenger";
  rideId: BookedRide | null;
};
type IncomingBooking = { _id: string; status: string; seatId?: string; attendance?: "pending" | "boarded" | "no_show"; boardedAt?: string | null; currentFare: number; lastOfferBy?: "driver" | "passenger"; payment_method?: "CASH" | "ONLINE" | null; payment_status?: "UNPAID" | "AWAITING_CONFIRMATION" | "PAID" | "REJECTED"; payment_proof_url?: string | null; passengerReview?: { rating?: number | null; comment?: string; submittedAt?: string | null }; passengerId?: { _id: string; name?: string }; rideId?: { _id?: string; pickup: string; destination: string; departureDate: string; departureTime: string; cost: number } };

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
  liveLocation?: { latitude: number; longitude: number; updatedAt?: string | null };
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
  const [tripActionId, setTripActionId] = useState<string | null>(null);
  const [tripActionError, setTripActionError] = useState("");
  const [fareDrafts, setFareDrafts] = useState<Record<string, string>>({});
  const [reviewRatings, setReviewRatings] = useState<Record<string, number>>({});
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [passengerReviewRatings, setPassengerReviewRatings] = useState<Record<string, number>>({});
  const [passengerReviewComments, setPassengerReviewComments] = useState<Record<string, string>>({});


  const loadBookings = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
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
      if (!silent) setLoading(false);
    }
  }, []);

  const respondToRequest = async (bookingId: string, action: "accept" | "decline" | "counter") => {
    const token = await AsyncStorage.getItem("token");
    const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/respond`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(action === "counter" ? { fare: Number(fareDrafts[bookingId]) } : {}) }),
    });
    const data = await response.json();
    if (!response.ok) {
      if (Platform.OS === "web") window.alert(data.message || "Unable to update request.");
      else Alert.alert("Booking request", data.message || "Unable to update request.");
      return;
    }
    setFareDrafts((drafts) => { const next = { ...drafts }; delete next[bookingId]; return next; });
    await loadBookings();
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

  const updateAttendance = async (bookingId: string, attendance: "boarded" | "no_show") => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/attendance`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ attendance }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update passenger attendance.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to update passenger attendance.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const updateTripStatus = async (rideId: string, tripStatus: string) => {
    try {
      setTripActionId(rideId);
      setTripActionError("");
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/${rideId}/trip-status`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ tripStatus }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update trip status.");
      await loadBookings();
    } catch (err) {
      setTripActionError(err instanceof Error ? err.message : "Unable to update trip status.");
    } finally {
      setTripActionId(null);
    }
  };

  const confirmCashCollection = async (bookingId: string) => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/confirm-cash`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to confirm cash collection.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to confirm cash collection.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const submitReview = async (bookingId: string) => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/review`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ rating: reviewRatings[bookingId] || 0, comment: reviewComments[bookingId] || "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit your review.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to submit your review.");
      setPaymentErrorBookingId(bookingId);
    } finally {
      setPaymentActionId(null);
    }
  };

  const submitPassengerReview = async (bookingId: string) => {
    try {
      setPaymentActionId(bookingId);
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/bookings/${bookingId}/passenger-review`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ rating: passengerReviewRatings[bookingId] || 0, comment: passengerReviewComments[bookingId] || "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit passenger review.");
      await loadBookings();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "Unable to submit passenger review.");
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

  useEffect(() => {
    if (!bookings.some((booking) => booking.status === "IN_PROGRESS")) return;
    const timer = setInterval(() => loadBookings(true), 15000);
    return () => clearInterval(timer);
  }, [bookings, loadBookings]);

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
          <PushNotificationButton />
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
            <TouchableOpacity style={styles.retryButton} onPress={() => loadBookings()}>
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
              const isActive = !cancelledByDriver && booking.status !== "NO_SHOW" && ride.status === "approved";
              return (
                <View key={booking._id} style={styles.bookingCard}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>Passenger booking</Text>
                    <Text style={[styles.bookedBadge, (cancelledByDriver || booking.status === "NO_SHOW") && styles.cancelledBadge]}>
                      {cancelledByDriver ? "Cancelled by driver" : booking.status === "requested" ? "Awaiting driver" : booking.status === "countered" ? "Fare offer pending" : booking.status === "NO_SHOW" ? "No-show" : ["APPROVED", "approved_pending_payment"].includes(booking.status) ? "Awaiting payment" : ride.status === "completed" || ["completed", "COMPLETED"].includes(booking.status) ? "Completed" : booking.status === "IN_PROGRESS" ? "Trip in progress" : "Confirmed"}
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
                  {booking.status === "countered" && booking.lastOfferBy === "driver" && <View style={styles.actions}><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(booking._id, "accept")}><Text style={styles.detailsText}>Accept Fare</Text></TouchableOpacity><TouchableOpacity style={styles.cancelButton} onPress={() => respondToRequest(booking._id, "decline")}><Text style={styles.cancelText}>Reject Offer</Text></TouchableOpacity><TextInput value={fareDrafts[booking._id] || ""} onChangeText={(value) => setFareDrafts((drafts) => ({ ...drafts, [booking._id]: value }))} keyboardType="decimal-pad" placeholder="Counter RM" style={styles.fareInput}/><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(booking._id, "counter")}><Text style={styles.detailsText}>Counter</Text></TouchableOpacity></View>}
                  {booking.status === "APPROVED" && <Text style={styles.workflowHint}>Driver approved your seat · choose a payment method in Ride Details.</Text>}
                  {booking.payment_status === "AWAITING_CONFIRMATION" && <Text style={styles.workflowHint}>Awaiting driver confirmation of your payment.</Text>}
                  {booking.payment_status === "REJECTED" && <Text style={styles.paymentError}>Payment was not received. Reopen Ride Details to retry or choose cash.</Text>}
                  {!!paymentError && paymentErrorBookingId === booking._id && <Text style={styles.paymentError}>{paymentError}</Text>}
                  {booking.status === "IN_PROGRESS" && ride.liveLocation && Number.isFinite(ride.liveLocation.latitude) && Number.isFinite(ride.liveLocation.longitude) && Date.now() - new Date(ride.liveLocation.updatedAt || 0).getTime() < 120000 && <TouchableOpacity style={styles.inlineLink} onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${ride.liveLocation!.latitude}&mlon=${ride.liveLocation!.longitude}#map=16/${ride.liveLocation!.latitude}/${ride.liveLocation!.longitude}`)}><Text style={styles.inlineLinkText}>View driver’s live location</Text></TouchableOpacity>}
                  {["CONFIRMED", "booked", "in_progress", "completed", "COMPLETED", "no_show"].includes(booking.status) && !!booking.rideId?._id && <ReportIssue rideId={booking.rideId._id} />}
                  {["completed", "COMPLETED"].includes(booking.status) && (booking.review?.submittedAt ? <Text style={styles.workflowHint}>Thanks for reviewing your driver ({booking.review.rating}/5).</Text> : <View style={styles.reviewPanel}><Text style={styles.workflowHint}>How was your trip? Leave a driver review.</Text><View style={styles.ratingRow}>{[1, 2, 3, 4, 5].map((star) => <TouchableOpacity key={star} onPress={() => setReviewRatings((items) => ({ ...items, [booking._id]: star }))}><Text style={[styles.ratingStar, star <= (reviewRatings[booking._id] || 0) && styles.ratingStarSelected]}>★</Text></TouchableOpacity>)}</View><TextInput value={reviewComments[booking._id] || ""} onChangeText={(value) => setReviewComments((items) => ({ ...items, [booking._id]: value }))} placeholder="Optional comment" style={styles.reviewInput} multiline/><TouchableOpacity disabled={paymentActionId === booking._id || !reviewRatings[booking._id]} style={[styles.detailsButton, !reviewRatings[booking._id] && styles.disabledButton]} onPress={() => submitReview(booking._id)}><Text style={styles.detailsText}>{paymentActionId === booking._id ? "Submitting…" : "Submit Review"}</Text></TouchableOpacity></View>)}
                  {booking.status === "CONFIRMED" && <Text style={styles.workflowHint}>Booking confirmed · {booking.payment_method === "CASH" ? "cash payment" : "DuitNow payment received"}</Text>}
                  {(booking.status === "requested" || booking.status === "countered") && !!ride.driverId?._id && <TouchableOpacity style={styles.inlineLink} onPress={() => router.push({ pathname: "/messages", params: { userId: ride.driverId!._id, rideId: ride._id } } as any)}><Text style={styles.inlineLinkText}>Message driver / negotiate fare</Text></TouchableOpacity>}
                  {isActive && booking.status !== "rejected" && <View style={styles.actions}>
                    <TouchableOpacity style={styles.detailsButton} onPress={() => router.push({ pathname: "/ride-details", params: { rideId: ride._id } })}>
                      <Text style={styles.detailsText}>{ride.tripStatus === "en_route" ? "Trip Details" : "Ride Details"}</Text>
                    </TouchableOpacity>
                    {(!ride.tripStatus || ride.tripStatus === "not_started") && <TouchableOpacity style={styles.cancelButton} disabled={cancellingRideId !== null} onPress={() => confirmCancel(ride._id)}>
                      {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Booking</Text>}
                    </TouchableOpacity>}
                  </View>}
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
                <Text style={styles.cardTitle}>{request.passengerId?.name || "Passenger"} · {request.seatId?.replaceAll("_", " ") || "Seat requested"} · {request.status === "CONFIRMED" || request.status === "booked" ? request.boardedAt ? "Boarded" : "Confirmed" : request.status === "approved_pending_payment" ? "Seat held · awaiting payment" : request.status === "in_progress" ? "On trip" : ["completed", "COMPLETED"].includes(request.status) ? "Trip complete" : request.status === "no_show" ? "No-show" : "Pending"}</Text>
                <Text style={styles.route}>{request.rideId?.pickup || "Pickup"} → {request.rideId?.destination || "Destination"}</Text>
                <Text style={styles.detail}>{request.rideId?.departureDate} · {request.rideId?.departureTime} · RM {Number(request.currentFare || request.rideId?.cost || 0).toFixed(2)}</Text>
                {request.status === "requested" && <View style={styles.actions}><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(request._id, "accept")}><Text style={styles.detailsText}>Approve</Text></TouchableOpacity><TouchableOpacity style={styles.cancelButton} onPress={() => respondToRequest(request._id, "decline")}><Text style={styles.cancelText}>Reject</Text></TouchableOpacity><TextInput value={fareDrafts[request._id] || ""} onChangeText={(value) => setFareDrafts((drafts) => ({ ...drafts, [request._id]: value }))} keyboardType="decimal-pad" placeholder="Counter RM" style={styles.fareInput}/><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(request._id, "counter")}><Text style={styles.detailsText}>Counter Fare</Text></TouchableOpacity></View>}
                {request.status === "countered" && request.lastOfferBy === "passenger" && <View><Text style={styles.workflowHint}>Passenger counteroffer: RM {Number(request.currentFare || 0).toFixed(2)}</Text><View style={styles.actions}><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(request._id, "accept")}><Text style={styles.detailsText}>Accept Offer</Text></TouchableOpacity><TouchableOpacity style={styles.cancelButton} onPress={() => respondToRequest(request._id, "decline")}><Text style={styles.cancelText}>Reject Offer</Text></TouchableOpacity><TextInput value={fareDrafts[request._id] || ""} onChangeText={(value) => setFareDrafts((drafts) => ({ ...drafts, [request._id]: value }))} keyboardType="decimal-pad" placeholder="Counter RM" style={styles.fareInput}/><TouchableOpacity style={styles.detailsButton} onPress={() => respondToRequest(request._id, "counter")}><Text style={styles.detailsText}>Counter</Text></TouchableOpacity></View></View>}
                {request.status === "countered" && request.lastOfferBy === "driver" && <Text style={styles.workflowHint}>Your fare offer is waiting for the passenger to respond.</Text>}
                {["CONFIRMED", "booked"].includes(request.status) && request.attendance === "pending" && <View style={styles.actions}><TouchableOpacity disabled={paymentActionId === request._id} style={styles.detailsButton} onPress={() => updateAttendance(request._id, "boarded")}><Text style={styles.detailsText}>Mark Boarded</Text></TouchableOpacity><TouchableOpacity disabled={paymentActionId === request._id} style={styles.cancelButton} onPress={() => updateAttendance(request._id, "no_show")}><Text style={styles.cancelText}>Mark No-Show</Text></TouchableOpacity></View>}
                {request.attendance === "boarded" && <Text style={styles.workflowHint}>Passenger boarded.</Text>}
                {request.attendance === "no_show" && <Text style={styles.paymentError}>Passenger marked as no-show.</Text>}
                {request.payment_status === "AWAITING_CONFIRMATION" && !!request.payment_proof_url && <><Text style={styles.workflowHint}>Online payment proof submitted. Verify the transfer against your DuitNow account.</Text><Image source={{ uri: request.payment_proof_url }} style={styles.receiptPreview} resizeMode="contain" /><View style={styles.actions}><TouchableOpacity disabled={paymentActionId === request._id} style={styles.detailsButton} onPress={() => verifyPayment(request._id, "confirm")}><Text style={styles.detailsText}>Confirm Received</Text></TouchableOpacity><TouchableOpacity disabled={paymentActionId === request._id} style={styles.cancelButton} onPress={() => verifyPayment(request._id, "reject")}><Text style={styles.cancelText}>Not Received</Text></TouchableOpacity></View></>}
                {["completed", "COMPLETED"].includes(request.status) && request.payment_method === "CASH" && request.payment_status === "UNPAID" && <TouchableOpacity disabled={paymentActionId === request._id} style={styles.detailsButton} onPress={() => confirmCashCollection(request._id)}><Text style={styles.detailsText}>{paymentActionId === request._id ? "Saving…" : "Confirm Cash Collected"}</Text></TouchableOpacity>}
                {["CONFIRMED", "booked", "in_progress", "completed", "COMPLETED", "no_show"].includes(request.status) && !!request.rideId?._id && <ReportIssue rideId={request.rideId._id} />}
                {["completed", "COMPLETED"].includes(request.status) && (request.passengerReview?.submittedAt ? <Text style={styles.workflowHint}>Passenger review submitted ({request.passengerReview.rating}/5).</Text> : <View style={styles.reviewPanel}><Text style={styles.workflowHint}>Review your passenger</Text><View style={styles.ratingRow}>{[1, 2, 3, 4, 5].map((star) => <TouchableOpacity key={star} onPress={() => setPassengerReviewRatings((items) => ({ ...items, [request._id]: star }))}><Text style={[styles.ratingStar, star <= (passengerReviewRatings[request._id] || 0) && styles.ratingStarSelected]}>★</Text></TouchableOpacity>)}</View><TextInput value={passengerReviewComments[request._id] || ""} onChangeText={(value) => setPassengerReviewComments((items) => ({ ...items, [request._id]: value }))} placeholder="Optional comment" style={styles.reviewInput} multiline/><TouchableOpacity disabled={paymentActionId === request._id || !passengerReviewRatings[request._id]} style={[styles.detailsButton, !passengerReviewRatings[request._id] && styles.disabledButton]} onPress={() => submitPassengerReview(request._id)}><Text style={styles.detailsText}>{paymentActionId === request._id ? "Submitting…" : "Submit Passenger Review"}</Text></TouchableOpacity></View>)}
                {!!paymentError && paymentErrorBookingId === request._id && <Text style={styles.paymentError}>{paymentError}</Text>}
                {!!request.passengerId?._id && <TouchableOpacity style={styles.inlineLink} onPress={() => router.push({ pathname: "/user-profile", params: { userId: request.passengerId!._id, rideId: request.rideId?._id } } as any)}><Text style={styles.inlineLinkText}>View passenger profile</Text></TouchableOpacity>}
                {!!request.passengerId?._id && <TouchableOpacity style={styles.inlineLink} onPress={() => router.push({ pathname: "/messages", params: { userId: request.passengerId!._id, rideId: request.rideId?._id } } as any)}><Text style={styles.inlineLinkText}>Message passenger / negotiate fare</Text></TouchableOpacity>}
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
                {tripActionError ? <Text style={styles.paymentError}>{tripActionError}</Text> : null}
                {ride.status === "approved" && ride.tripStatus !== "completed" && <TouchableOpacity disabled={tripActionId === ride._id} style={styles.detailsButton} onPress={() => updateTripStatus(ride._id, ride.tripStatus === "en_route" ? "arrived" : ride.tripStatus === "arrived" ? "completed" : "en_route")}>
                  {tripActionId === ride._id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.detailsText}>{ride.tripStatus === "en_route" ? "Mark Arrived" : ride.tripStatus === "arrived" ? "Complete Trip" : "Start Trip"}</Text>}
                </TouchableOpacity>}
                <Text style={styles.route}>{ride.pickup} <Text style={styles.arrow}>→</Text> {ride.destination}</Text>
                <Text style={styles.detail}>{displayDepartureDate(ride)} · {displayDepartureTime(ride)}</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.detail}>{ride.seats} seats available</Text>
                  <Text style={styles.cost}>RM {Number(ride.cost).toFixed(2)} / person</Text>
                </View>
                {ride.status === "approved" && (!ride.tripStatus || ride.tripStatus === "not_started") && <TouchableOpacity style={[styles.cancelButton, styles.cancelPublishedButton]} disabled={cancellingRideId !== null} onPress={() => confirmCancelPublishedRide(ride._id)}>
                  {cancellingRideId === ride._id ? <ActivityIndicator color="#B42318" /> : <Text style={styles.cancelText}>Cancel Published Ride</Text>}
                </TouchableOpacity>}
                {ride.status === "approved" && ride.tripStatus === "en_route" && <TouchableOpacity style={styles.detailsButton} onPress={() => router.push({ pathname: "/ride-details", params: { rideId: ride._id } })}><Text style={styles.detailsText}>Trip Details · Live map & Safety</Text></TouchableOpacity>}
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
  fareInput: { minWidth: 92, height: 40, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: "#E5D9CC", backgroundColor: "#FFFFFF", color: "#333333", fontSize: 12 },
  reviewPanel: { marginTop: 10, padding: 12, gap: 8, borderRadius: 10, backgroundColor: "#FFF8F0", borderWidth: 1, borderColor: "#F1E2D3" },
  ratingRow: { flexDirection: "row", gap: 8 },
  ratingStar: { fontSize: 28, color: "#D8CEC4" },
  ratingStarSelected: { color: "#F28A24" },
  reviewInput: { minHeight: 60, padding: 10, borderWidth: 1, borderColor: "#E5D9CC", borderRadius: 8, backgroundColor: "#FFFFFF", color: "#333333", textAlignVertical: "top" },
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
