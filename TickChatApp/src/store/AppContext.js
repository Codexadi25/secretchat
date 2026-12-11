import React, { createContext, useContext, useReducer } from 'react';

const initialState = {
  user: null,
  profile: null,
  rooms: [],
  activeRoom: null,
  tab: 'home',
  notice: '',
  viewingUid: null,
  messagesByRoom: {},
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.payload };
    case 'SET_PROFILE':
      return { ...state, profile: action.payload };
    case 'SET_ROOMS':
      return { ...state, rooms: action.payload };
    case 'SET_ACTIVE_ROOM':
      return { ...state, activeRoom: action.payload };
    case 'SET_TAB':
      return { ...state, tab: action.payload };
    case 'SET_NOTICE':
      return { ...state, notice: action.payload };
    case 'SET_VIEWING_UID':
      return { ...state, viewingUid: action.payload };
    case 'SET_ROOM_MESSAGES':
      return {
        ...state,
        messagesByRoom: {
          ...state.messagesByRoom,
          [action.roomId]: action.messages,
        },
      };
    case 'RESET':
      return initialState;
    default:
      return state;
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return <AppContext.Provider value={{ state, dispatch }}>{children}</AppContext.Provider>;
}

export function useAppStore() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppProvider');
  return ctx;
}
