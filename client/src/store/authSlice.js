import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut
} from "firebase/auth";
import { auth, googleProvider } from "../firebase";

let pendingConfirmation = null;

export const serializeUser = (u) =>
  u
    ? {
        uid: u.uid,
        email: u.email || null,
        phoneNumber: u.phoneNumber || null,
        displayName: u.displayName || null,
        photoURL: u.photoURL || null
      }
    : null;

export const signInWithGoogle = createAsyncThunk(
  "auth/signInWithGoogle",
  async (_, { rejectWithValue }) => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return serializeUser(cred.user);
    } catch (err) {
      return rejectWithValue(err.message || "Google sign-in failed.");
    }
  }
);

export const sendPhoneOtp = createAsyncThunk(
  "auth/sendPhoneOtp",
  async ({ phoneNumber, appVerifier }, { rejectWithValue }) => {
    try {
      pendingConfirmation = await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
      return true;
    } catch (err) {
      return rejectWithValue(err.message || "Failed to send verification code.");
    }
  }
);

export const verifyPhoneOtp = createAsyncThunk(
  "auth/verifyPhoneOtp",
  async (otp, { rejectWithValue }) => {
    try {
      if (!pendingConfirmation) {
        throw new Error("No pending verification. Request a new code.");
      }
      const cred = await pendingConfirmation.confirm(otp);
      pendingConfirmation = null;
      return serializeUser(cred.user);
    } catch (err) {
      return rejectWithValue(err.message || "Invalid verification code.");
    }
  }
);

export const sendEmailOtp = createAsyncThunk(
  "auth/sendEmailOtp",
  async (email, { rejectWithValue }) => {
    try {
      await sendSignInLinkToEmail(auth, email, {
        url: window.location.origin,
        handleCodeInApp: true
      });
      localStorage.setItem("secretchat-email-signin", email);
      return true;
    } catch (err) {
      return rejectWithValue(err.message || "Failed to send email sign-in link.");
    }
  }
);

export const completeEmailOtp = createAsyncThunk(
  "auth/completeEmailOtp",
  async (href, { rejectWithValue }) => {
    try {
      if (!isSignInWithEmailLink(auth, href)) return null;
      let email = localStorage.getItem("secretchat-email-signin");
      if (!email) {
        email = window.prompt("Please confirm your email address to complete sign-in:");
      }
      if (!email) throw new Error("Email is required to complete sign-in.");
      const cred = await signInWithEmailLink(auth, email.trim(), href);
      localStorage.removeItem("secretchat-email-signin");
      return serializeUser(cred.user);
    } catch (err) {
      return rejectWithValue(err.message || "Failed to verify email sign-in link.");
    }
  }
);

export const signOutUser = createAsyncThunk(
  "auth/signOutUser",
  async (_, { rejectWithValue }) => {
    try {
      pendingConfirmation = null;
      await signOut(auth);
      return null;
    } catch (err) {
      return rejectWithValue(err.message || "Sign out failed.");
    }
  }
);

const authSlice = createSlice({
  name: "auth",
  initialState: {
    user: null,
    authReady: false,
    loading: false,
    otpSent: false,
    emailSent: false,
    error: null
  },
  reducers: {
    setUser(state, action) {
      state.user = action.payload;
      state.authReady = true;
    },
    clearAuthError(state) {
      state.error = null;
    },
    resetPhoneAuth(state) {
      pendingConfirmation = null;
      state.otpSent = false;
      state.emailSent = false;
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(signInWithGoogle.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(signInWithGoogle.fulfilled, (state, action) => {
        state.loading = false;
        state.user = action.payload;
      })
      .addCase(signInWithGoogle.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(sendPhoneOtp.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(sendPhoneOtp.fulfilled, (state) => {
        state.loading = false;
        state.otpSent = true;
      })
      .addCase(sendPhoneOtp.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(verifyPhoneOtp.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(verifyPhoneOtp.fulfilled, (state, action) => {
        state.loading = false;
        state.otpSent = false;
        state.user = action.payload;
      })
      .addCase(verifyPhoneOtp.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(sendEmailOtp.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(sendEmailOtp.fulfilled, (state) => {
        state.loading = false;
        state.emailSent = true;
      })
      .addCase(sendEmailOtp.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(completeEmailOtp.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(completeEmailOtp.fulfilled, (state, action) => {
        state.loading = false;
        state.emailSent = false;
        if (action.payload) state.user = action.payload;
      })
      .addCase(completeEmailOtp.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(signOutUser.fulfilled, (state) => {
        state.user = null;
        state.otpSent = false;
        state.emailSent = false;
        state.error = null;
      })
      .addCase(signOutUser.rejected, (state, action) => {
        state.error = action.payload;
      });
  }
});

export const { setUser, clearAuthError, resetPhoneAuth } = authSlice.actions;
export default authSlice.reducer;
