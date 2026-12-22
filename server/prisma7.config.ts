import 'dotenv/config'              // ye line hai? bina iske DIRECT_URL undefined
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DIRECT_URL!,   // DATABASE_URL to nahi likha yahan? ye DIRECT hona chahiye
  },
})
