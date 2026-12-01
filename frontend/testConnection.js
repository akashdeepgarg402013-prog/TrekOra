import { supabase } from './supabase';

const { data, error } = await supabase
    .from('connection_test')
    .select('*');

console.log(error || data);
