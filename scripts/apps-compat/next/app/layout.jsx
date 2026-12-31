import './tasty-setup';
import { Registry } from './registry';

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <Registry>{children}</Registry>
      </body>
    </html>
  );
}
