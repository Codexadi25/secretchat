import { createSlice } from '@reduxjs/toolkit';

const appSlice = createSlice({
  name: 'app',
  initialState: {
    user: null,
    profile: null,
    rooms: [],
    activeRoom: null,
    tab: 'home',
    notice: '',
    viewingUid: null,
    messagesByRoom: {},
  },
  reducers: {
    setUser: (state, action) => { state.user = action.payload; },
    setProfile: (state, action) => { state.profile = action.payload; },
    setRooms: (state, action) => { state.rooms = action.payload; },
    setActiveRoom: (state, action) => { state.activeRoom = action.payload; },
    setTab: (state, action) => { state.tab = action.payload; },
    setNotice: (state, action) => { state.notice = action.payload; },
    setViewingUid: (state, action) => { state.viewingUid = action.payload; },
    setRoomMessages: (state, action) => {
      state.messagesByRoom[action.payload.roomId] = action.payload.messages;
    },
    resetApp: () => ({
      user: null,
      profile: null,
      rooms: [],
      activeRoom: null,
      tab: 'home',
      notice: '',
      viewingUid: null,
      messagesByRoom: {},
    }),
  },
});

export const {
  setUser,
  setProfile,
  setRooms,
  setActiveRoom,
  setTab,
  setNotice,
  setViewingUid,
  setRoomMessages,
  resetApp,
} = appSlice.actions;

export default appSlice.reducer;
