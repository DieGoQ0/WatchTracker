import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import 'react-native-url-polyfill/auto';

// MIS CLAVES

const supabaseUrl = 'https://dvvxnoizgarmnxmgvmsy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR2dnhub2l6Z2FybW54bWd2bXN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU4MDI5OTIsImV4cCI6MjA4MTM3ODk5Mn0.PyiZi202-X21VBoWtvnr9QrTYASpK_mGJhUIXgR9oiM';


// En el entorno de compilación estática (Node.js) 'window' no existe, por lo que usamos un almacenamiento en memoria simulado
const safeStorage = typeof window !== 'undefined' ? AsyncStorage : {
    getItem: (key) => Promise.resolve(null),
    setItem: (key, value) => Promise.resolve(),
    removeItem: (key) => Promise.resolve(),
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
        storage: safeStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});