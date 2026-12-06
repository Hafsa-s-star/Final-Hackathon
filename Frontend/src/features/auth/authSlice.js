import { createSlice } from '@reduxjs/toolkit'

const authSlice = createSlice({
  name: 'auth',
  initialState: { user: null, checked: false },
  reducers: {
    setUser(state, action) {
      state.user = action.payload
    },
    setSessionChecked(state, action) {
      state.checked = action.payload
    },
    clearSession(state) {
      state.user = null
    },
  },
})

export const { setUser, setSessionChecked, clearSession } = authSlice.actions
export default authSlice.reducer
