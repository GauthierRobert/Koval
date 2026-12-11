// Temporary: signs the browser in as the mock API's fake athlete, then opens the demo ride.
localStorage.setItem('token', 'mock-token');
location.replace('/active-session?demo=1');
