@echo off
echo === iTravelle Leads Test App Setup ===
echo.

echo [1/4] Installing Python dependencies...
cd backend
pip install -r requirements.txt

echo.
echo [2/4] Running Django migrations...
python manage.py makemigrations leads
python manage.py migrate

echo.
echo [3/4] Installing frontend dependencies...
cd ..\frontend
npm install

echo.
echo [4/4] Setup complete!
echo.
echo To run the app:
echo   Terminal 1 (backend):  cd backend ^& python manage.py runserver
echo   Terminal 2 (frontend): cd frontend ^& npm run dev
echo.
echo Backend runs on:  http://localhost:8000
echo Frontend runs on: http://localhost:5173
echo.
echo Make sure to edit backend\.env with your API keys before starting.
pause
