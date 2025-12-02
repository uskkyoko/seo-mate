# Extension Deployment Notes

## Before Deploying to Production

### 1. Update API Base URL

**File**: `extension/background.js` (Line 5)

**Change:**
```javascript
const API_BASE = 'http://127.0.0.1:8000'; // TODO: UPDATE FOR PRODUCTION
```

**To:**
```javascript
const API_BASE = 'https://your-production-api-domain.com';
```

### 2. Update Manifest Permissions

**File**: `extension/manifest.json` (Lines 19-24)

**For Production**, remove localhost entries and add your production API:
```json
"host_permissions": [
  "https://api.openai.com/",
  "https://your-production-api-domain.com/*"
]
```

**For Development**, keep localhost:
```json
"host_permissions": [
  "https://api.openai.com/",
  "http://127.0.0.1:8000/*",
  "http://localhost:8000/*"
]
```

### 3. Update Version

**File**: `extension/manifest.json` (Line 4)

Increment version number before each deployment:
```json
"version": "1.0.1"
```

### 4. Test Checklist

- [ ] Extension connects to production API
- [ ] No console errors in browser DevTools
- [ ] Credit purchase flow works
- [ ] SEO generation works
- [ ] CORS is properly configured on backend
- [ ] All permissions are correct

### 5. Chrome Web Store Submission

1. Package extension (zip all files except node_modules)
2. Upload to Chrome Web Store Developer Dashboard
3. Fill out store listing
4. Submit for review

---

## Development vs Production

### Development
- API_BASE: `http://127.0.0.1:8000`
- Console logs: Enabled (for debugging)
- Localhost permissions: Included

### Production
- API_BASE: `https://your-production-api-domain.com`
- Console logs: Removed (only errors/warnings remain)
- Localhost permissions: Removed

---

## Quick Production Build

1. Update `API_BASE` in `background.js`
2. Update `host_permissions` in `manifest.json`
3. Increment version in `manifest.json`
4. Test locally with production API
5. Package and submit

