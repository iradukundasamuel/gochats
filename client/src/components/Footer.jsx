import { Link } from "react-router-dom";

export default function Footer({ className = "" }) {
  return (
    <footer className={`site-footer ${className}`}>
      <p>&copy; 2026 Goprin Technologies. All rights reserved.</p>
      <p>Developed by Iradukunda Samuel</p>
      <p><Link to="/install">Get the app</Link></p>
    </footer>
  );
}
